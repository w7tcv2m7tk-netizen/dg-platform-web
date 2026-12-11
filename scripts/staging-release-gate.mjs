import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { migrationLedgerDigest } from "../src/lib/staging-runtime-attestation.mjs";
import { STAGING } from "../src/lib/staging-side-effect-policy.mjs";

const repository = "w7tcv2m7tk-netizen/dg-platform-web";
const preflight = "/Volumes/Developer/Tools/dev-preflight.sh";
const guardedVercel = "/Volumes/Developer/Tools/dev-authority/bin/vercel";
const commonGit = "/Volumes/Developer/DigitalGate/dg-platform-web/.git";
const workflows = ["checkout-release.yml", "commercial-contract.yml"];
const sha = /^[a-f0-9]{40}$/;
const digest = /^[a-f0-9]{64}$/;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const deploymentId = /^dpl_[a-zA-Z0-9]+$/;
const deploymentUrl = /^[a-z0-9][a-z0-9-]*\.vercel\.app$/;

const configChecks = [
  "effective_database_binding",
  "preview_scope_and_overrides",
  "production_database_excluded",
  "restricted_role_grants",
  "synthetic_dataset",
  "stripe_test_or_disabled",
  "communications_sink_or_disabled",
  "scheduled_and_direct_outbound_denied",
  "alias_preservation",
  "migration_free_build",
];
function requireCheck(condition, code) {
  if (!condition) {
    const error = new Error(code);
    error.name = "StagingHold";
    throw error;
  }
}

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function keyFrom(value) {
  try {
    const key = createPublicKey(value);
    if (key.asymmetricKeyType === "ed25519") return key;
  } catch {
    // A malformed trust root must not be interpolated into the diagnostic.
  }
  throw new Error("INVALID_ATTESTATION_KEY");
}

export function loadBaseline(bytes, approvedDigest) {
  requireCheck(digest.test(approvedDigest ?? "") && hash(bytes) === approvedDigest, "BASELINE_DIGEST_NOT_APPROVED");
  const baseline = JSON.parse(bytes);
  requireCheck(
    baseline.version === 1 &&
      /^team_[a-zA-Z0-9]+$/.test(baseline.teamId) &&
      /^prj_[a-zA-Z0-9]+$/.test(baseline.projectId) &&
      baseline.target === "preview" &&
      identifier.test(baseline.neonProjectId) &&
      /^br-[a-z0-9-]+$/.test(baseline.branchId) &&
      /^ep-[a-z0-9-]+$/.test(baseline.endpointId) &&
      identifier.test(baseline.role) &&
      digest.test(baseline.grantsSha256) &&
      digest.test(baseline.inputMetadataSha256) &&
      baseline.stripe === "disabled" && baseline.communications === "disabled" &&
      ((baseline.bootstrap === true && !baseline.rollbackDeploymentId && !baseline.rollbackSha) ||
        (baseline.bootstrap === false && deploymentId.test(baseline.rollbackDeploymentId) && sha.test(baseline.rollbackSha))),
    "INVALID_BASELINE",
  );
  requireCheck(
    !["prj_RzOMts2AdqpKtbAgZ72GLKs55AJ2", "prj_zQokVJNsE1nG14fqoJRcs2SckgPo"].includes(baseline.projectId) &&
      baseline.neonProjectId !== "gentle-sky-35028642",
    "PRODUCTION_IDS_FORBIDDEN",
  );
  requireCheck(baseline.teamId === "team_iPzymtvuRlJYNcgA5Fns8vgI" && baseline.projectName === STAGING.projectName &&
    baseline.neonProjectId === STAGING.neonProjectId && baseline.branchId === STAGING.branchId &&
    baseline.endpointId === STAGING.endpointId && baseline.role === STAGING.role, "UNAPPROVED_STAGING_TUPLE");
  const configKey = keyFrom(baseline.configPublicKey);
  const runtimeKey = keyFrom(baseline.runtimePublicKey);
  requireCheck(!configKey.equals(runtimeKey), "ATTESTATION_KEYS_MUST_BE_DISTINCT");
  return { baseline, approvedDigest, configKey, runtimeKey };
}

function readAttestation(envelope, key, binding, checks, now, maxAge = 15 * 60_000) {
  requireCheck(typeof envelope?.payload === "string" && typeof envelope.signature === "string", "ATTESTATION_MISSING");
  const payload = Buffer.from(envelope.payload, "base64url");
  requireCheck(payload.length <= 16_384 && verify(null, payload, key, Buffer.from(envelope.signature, "base64url")), "ATTESTATION_SIGNATURE_INVALID");
  const record = JSON.parse(payload);
  for (const [field, expected] of Object.entries(binding)) {
    requireCheck(record[field] === expected, "ATTESTATION_BINDING_MISMATCH");
  }
  const observed = Date.parse(record.verifiedAt ?? "");
  requireCheck(Number.isFinite(observed) && observed <= now && now - observed <= maxAge, "ATTESTATION_STALE");
  for (const check of checks) {
    requireCheck(record.checks?.[check] === true, `ATTESTATION_CHECK_REQUIRED:${check}`);
  }
  return { digest: hash(payload), verifiedAt: new Date(observed).toISOString() };
}

function runJson(binary, args, errorCode) {
  try {
    return JSON.parse(execFileSync(binary, args, {
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, maxBuffer: 2 ** 20,
    }));
  } catch {
    throw new Error(errorCode);
  }
}

function verifyCheckout(expectedSha) {
  try {
    execFileSync(preflight, ["--project", "DigitalGate", "--path", process.cwd()], { stdio: "ignore", timeout: 30_000 });
    const git = (...args) => execFileSync("/usr/bin/git", ["--no-optional-locks", ...args], { encoding: "utf8", timeout: 10_000 }).trim();
    requireCheck(git("rev-parse", "--path-format=absolute", "--git-common-dir") === commonGit, "REPOSITORY_IDENTITY_MISMATCH");
    requireCheck(git("rev-parse", "HEAD") === expectedSha && git("status", "--porcelain") === "", "CHECKOUT_MUST_MATCH_CLEAN_SHA");
  } catch (error) {
    if (error.name === "StagingHold") throw error;
    throw new Error("DEVELOPER_PREFLIGHT_OR_GIT_FAILED");
  }
}

export function verifyCi(pr, runs, intent) {
  requireCheck(pr?.state === "open" && pr.head?.sha === intent.sha && pr.head.repo?.full_name === repository && pr.base?.repo?.full_name === repository, "PR_SOURCE_MISMATCH");
  return workflows.map((workflow) => {
    const latest = runs[workflow]?.workflow_runs?.[0];
    requireCheck(
      latest?.head_sha === intent.sha && latest.event === "pull_request" &&
      latest.path === `.github/workflows/${workflow}` &&
      latest.repository?.full_name === repository &&
      latest.head_repository?.full_name === repository &&
      latest.pull_requests?.some((item) => item.number === intent.pr) &&
      latest.status === "completed" && latest.conclusion === "success" &&
      Number.isSafeInteger(latest.id),
      `EXACT_HEAD_CI_REQUIRED:${workflow}`,
    );
    return latest.id;
  });
}

export function providerInputDigest(metadata, integrations) {
  requireCheck(Array.isArray(metadata?.envs) && !metadata.pagination?.next &&
    Array.isArray(integrations?.configurations) && !integrations.pagination?.next, "PROVIDER_INPUT_METADATA_UNAVAILABLE");
  const rows = metadata.envs.map((row) => {
    requireCheck(typeof row.id === "string" && typeof row.key === "string" &&
      typeof row.type === "string" && Array.isArray(row.target), "ENV_SCOPE_METADATA_UNAVAILABLE");
    return {
      id: row.id, key: row.key, type: row.type, target: [...row.target].sort(),
      gitBranch: row.gitBranch ?? null, configurationId: row.configurationId ?? null,
      sharedEnvVarId: row.sharedEnvVarId ?? null,
      // The runtime checks the pin's exact value. Its update time cannot enter its own digest.
      updatedAt: row.key === "DG_STAGING_APPROVED_BASELINE_SHA256" ? null : row.updatedAt ?? row.createdAt ?? null,
      customEnvironmentIds: [...(row.customEnvironmentIds ?? [])].sort(),
    };
  });
  const db = rows.filter((row) => row.key === "DATABASE_URL");
  requireCheck(db.length === 1 && ["sensitive", "secret"].includes(db[0].type) && db[0].target.join() === "preview" &&
    !db[0].gitBranch && !db[0].configurationId && !db[0].sharedEnvVarId &&
    !db[0].customEnvironmentIds.length && Number.isFinite(db[0].updatedAt), "PREVIEW_DATABASE_SCOPE_NOT_DEDICATED");
  const installs = integrations.configurations.map((entry) => {
    requireCheck(typeof entry.id === "string" && typeof entry.slug === "string" &&
      typeof entry.projectSelection === "string", "INTEGRATION_SCOPE_METADATA_UNAVAILABLE");
    return {
      id: entry.id, slug: entry.slug, projectSelection: entry.projectSelection,
      projects: Array.isArray(entry.projects) ? [...entry.projects].sort() : null,
      updatedAt: entry.updatedAt ?? null,
    };
  });
  const byId = (a, b) => a.id.localeCompare(b.id, "en");
  return hash(JSON.stringify({ rows: rows.sort(byId), installs: installs.sort(byId) }));
}

function verifyDeployment(observed, baseline, id, expectedSha) {
  requireCheck(
    observed?.id === id && observed.projectId === baseline.projectId &&
      observed.teamId === baseline.teamId &&
      (observed.target === "preview" || observed.target === null) &&
      observed.customEnvironment == null && observed.customEnvironmentId == null &&
      observed.readyState === "READY" && observed.gitSource?.sha === expectedSha &&
      deploymentUrl.test(observed.url ?? ""),
    "DEPLOYMENT_IDENTITY_OR_PROVENANCE_UNVERIFIED",
  );
  return observed.url;
}

export async function verifyRelease(trust, intent, sources, now = Date.now()) {
  const { baseline, approvedDigest, configKey, runtimeKey } = trust;
  requireCheck(sha.test(intent.sha ?? "") && Number.isSafeInteger(intent.pr) && intent.pr > 0, "INVALID_RELEASE_INTENT");
  requireCheck(identifier.test(intent.releaseIntentId ?? ""), "INVALID_RELEASE_INTENT");
  const post = intent.deploymentId !== undefined;
  requireCheck(!post || deploymentId.test(intent.deploymentId), "INVALID_DEPLOYMENT_ID");
  const binding = {
    baselineSha256: approvedDigest,
    inputMetadataSha256: baseline.inputMetadataSha256,
    sourceSha: intent.sha,
    releaseIntentId: intent.releaseIntentId,
    teamId: baseline.teamId,
    projectId: baseline.projectId,
    target: "preview",
    neonProjectId: baseline.neonProjectId,
    branchId: baseline.branchId,
    endpointId: baseline.endpointId,
    role: baseline.role,
    grantsSha256: baseline.grantsSha256,
    stripe: baseline.stripe,
    communications: baseline.communications,
  };
  const config = readAttestation(intent.configReceipt, configKey, { ...binding, kind: "configuration" }, configChecks, now, post ? 2 * 60 * 60_000 : undefined);
  const [ci, project, neon, rollback, inputDigest] = await Promise.all([
    sources.ci(intent),
    sources.project(baseline),
    sources.neon(baseline),
    baseline.bootstrap ? null : sources.deployment(baseline, baseline.rollbackDeploymentId),
    sources.inputs(baseline),
  ]);
  const runs = verifyCi(ci.pr, ci.runs, intent);
  requireCheck(project?.id === baseline.projectId && project.accountId === baseline.teamId && project.name === baseline.projectName && project.link == null, "VERCEL_PROJECT_UNVERIFIED");
  requireCheck(project.ssoProtection?.deploymentType === baseline.protection && ["all", "preview", "all_except_custom_domains"].includes(baseline.protection), "PREVIEW_PROTECTION_UNVERIFIED");
  requireCheck(neon.branches?.length === 1 && neon.branches[0]?.id === baseline.branchId && neon.branches[0]?.project_id === baseline.neonProjectId, "NEON_BRANCH_DRIFT_OR_VISIBILITY_GAP");
  requireCheck(neon.endpoints?.length === 1 && neon.endpoints[0]?.id === baseline.endpointId &&
    neon.endpoints[0]?.branch_id === baseline.branchId && neon.endpoints[0]?.project_id === baseline.neonProjectId &&
    neon.endpoints[0]?.disabled === false, "NEON_ENDPOINT_DRIFT_OR_VISIBILITY_GAP");
  requireCheck(inputDigest === baseline.inputMetadataSha256, "PROVIDER_INPUT_DRIFT");
  const rollbackEvidence = baseline.bootstrap
    ? { mode: "quarantine-without-alias" }
    : { deploymentId: baseline.rollbackDeploymentId, sha: baseline.rollbackSha,
        url: `https://${verifyDeployment(rollback, baseline, baseline.rollbackDeploymentId, baseline.rollbackSha)}` };
  const evidence = {
    version: 1,
    baselineSha256: approvedDigest,
    source: { repository, sha: intent.sha, ciReceiptId: runs.join("-") },
    provenance: {
      releaseIntentId: intent.releaseIntentId, providerReceiptSha256: config.digest, verifiedAt: new Date(now).toISOString(),
    },
  };
  if (!post) return { status: "preflight-pass", rollback: rollbackEvidence, evidence };

  const deployment = await sources.deployment(baseline, intent.deploymentId);
  const hostname = verifyDeployment(deployment, baseline, intent.deploymentId, intent.sha);
  requireCheck(Array.isArray(deployment.alias) && deployment.alias.every((alias) => alias === hostname),
    "DEPLOYMENT_ALIAS_STATE_UNVERIFIED");
  if (deployment.integrationActions != null) {
    requireCheck(Array.isArray(deployment.integrationActions) && deployment.integrationActions.length === 0,
      "UNEXPECTED_DEPLOYMENT_INTEGRATION_ACTION");
  }
  requireCheck(await sources.unauthenticatedStatus(hostname) === 401, "UNAUTHENTICATED_PREVIEW_NOT_REJECTED");
  const nonce = randomBytes(32).toString("hex");
  const migrationSha256 = await sources.migrationDigest();
  requireCheck(digest.test(migrationSha256 ?? ""), "LOCAL_MIGRATION_LEDGER_UNAVAILABLE");
  const observation = await sources.runtimeObservation(hostname, {
    nonce, intent: intent.releaseIntentId, baseline: approvedDigest, sha: intent.sha, migration: migrationSha256,
  });
  requireCheck(observation?.status === "pass", "RUNTIME_OBSERVATION_REJECTED");
  const runtime = readAttestation(observation, runtimeKey, {
    kind: "runtime-observation-v1", nonce, baselineSha256: approvedDigest,
    releaseIntentId: intent.releaseIntentId, sourceSha: intent.sha,
    projectId: baseline.projectId, target: "preview", deploymentId: intent.deploymentId, deploymentHostname: hostname,
    endpointId: baseline.endpointId, role: baseline.role, databaseMarker: "synthetic-staging-v1", migrationSha256,
    stripe: baseline.stripe, communications: baseline.communications, cron: "denied",
  }, [], now + 60_000, 3 * 60_000);
  const readyAt = Number(deployment.ready ?? deployment.readyAt);
  const createdAt = Number(deployment.createdAt);
  const preflightAge = createdAt - Date.parse(config.verifiedAt);
  requireCheck(Number.isFinite(readyAt) && readyAt >= createdAt && readyAt <= Date.parse(runtime.verifiedAt) &&
    preflightAge >= 0 && preflightAge <= 15 * 60_000, "ATTESTATION_DEPLOYMENT_ORDER_UNVERIFIED");
  requireCheck(await sources.authenticatedHealth(hostname), "AUTHENTICATED_STAGING_HEALTH_FAILED");
  requireCheck(await sources.tenantSmoke(hostname, intent.syntheticInvoices), "SYNTHETIC_TENANT_SMOKE_FAILED");
  return {
    status: "runtime-pass",
    rollback: rollbackEvidence,
    evidence: {
      ...evidence,
      deployment: {
        teamId: baseline.teamId, projectId: baseline.projectId, deploymentId: intent.deploymentId,
        target: "preview", protected: true, inputMetadataSha256: baseline.inputMetadataSha256,
      },
      database: {
        projectId: baseline.neonProjectId, branchId: baseline.branchId, endpointId: baseline.endpointId, role: baseline.role,
        grantsSha256: baseline.grantsSha256, syntheticOnly: true, productionAccess: false, unexpectedOverrides: false,
      },
      controls: {
        stripe: baseline.stripe, communications: baseline.communications, externalRecipients: false,
        automation: "schedules-and-direct-invocation-denied", runtimeIdentity: intent.deploymentId, tenantIsolation: "pass",
      },
      provenance: { ...evidence.provenance, runtimeReceiptSha256: runtime.digest },
    },
  };
}

function vercel(path, baseline) {
  const team = encodeURIComponent(baseline.teamId);
  return runJson(guardedVercel, ["api", `${path}${path.includes("?") ? "&" : "?"}teamId=${team}`], "VERCEL_READ_ACCESS_REQUIRED");
}

function github(path) {
  return runJson("/opt/homebrew/bin/gh", ["api", path], "GITHUB_READ_ACCESS_REQUIRED");
}

async function neonMetadata(projectId, collection) {
  const token = process.env.DG_STAGING_NEON_READ_TOKEN;
  requireCheck(token, "NEON_METADATA_READ_CREDENTIAL_REQUIRED");
  const url = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/${collection}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  requireCheck(response.ok, "NEON_READ_ACCESS_REQUIRED");
  return response.json();
}

const liveSources = {
  ci(intent) {
    const prefix = `repos/${repository}`;
    const pr = github(`${prefix}/pulls/${intent.pr}`);
    const runs = Object.fromEntries(workflows.map((workflow) => [
      workflow, github(`${prefix}/actions/workflows/${workflow}/runs?head_sha=${intent.sha}&event=pull_request&per_page=1`),
    ]));
    return { pr, runs };
  },
  project: (baseline) => vercel(`/v9/projects/${baseline.projectId}`, baseline),
  deployment: (baseline, id) => vercel(`/v13/deployments/${id}`, baseline),
  async neon(baseline) {
    const [branches, endpoints] = await Promise.all([
      neonMetadata(baseline.neonProjectId, "branches"), neonMetadata(baseline.neonProjectId, "endpoints"),
    ]);
    return {
      branches: branches.pagination?.cursor ? null : branches.branches,
      endpoints: endpoints.pagination?.cursor ? null : endpoints.endpoints,
    };
  },
  async inputs(baseline) {
    const metadata = vercel(`/v10/projects/${baseline.projectId}/env?decrypt=false`, baseline);
    const integrations = vercel("/v1/integrations/configurations?view=account", baseline);
    return providerInputDigest(metadata, Array.isArray(integrations) ? { configurations: integrations } : integrations);
  },
  migrationDigest() {
    const root = resolve("packages/database/prisma/migrations");
    return migrationLedgerDigest(readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => ({
      migration_name: entry.name, checksum: hash(readFileSync(resolve(root, entry.name, "migration.sql"))), complete: true,
    })));
  },
  async runtimeObservation(hostname, challenge) {
    const token = process.env.DG_STAGING_HEALTH_OIDC_TOKEN;
    const auth = process.env.DG_STAGING_ATTESTATION_TOKEN;
    requireCheck(token && auth, "STAGING_ATTESTATION_READ_IDENTITY_REQUIRED");
    const query = new URLSearchParams(challenge);
    const response = await fetch(`https://${hostname}/api/v1/operator/staging-runtime-attestation?${query}`, {
      headers: { "x-vercel-trusted-oidc-idp-token": token, "x-dg-staging-attestation": auth, Authorization: `Bearer ${auth}` },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    requireCheck(response.ok, "STAGING_RUNTIME_OBSERVATION_UNAVAILABLE");
    return response.json();
  },
  async tenantSmoke(hostname, invoices) {
    requireCheck(
      invoices && identifier.test(invoices.owned ?? "") && identifier.test(invoices.foreign ?? "") &&
      invoices.owned !== invoices.foreign && identifier.test(invoices.number ?? ""),
      "APPROVED_SYNTHETIC_INVOICE_FIXTURES_REQUIRED",
    );
    const token = process.env.DG_STAGING_HEALTH_OIDC_TOKEN;
    const session = process.env.DG_STAGING_SYNTHETIC_CLERK_SESSION;
    requireCheck(token && /^ey[A-Za-z0-9_.-]+$/.test(session ?? ""), "SYNTHETIC_CLERK_SESSION_REQUIRED");
    const request = (id, download, authenticate) => fetch(
      `https://${hostname}/api/v1/commerce/invoices/${encodeURIComponent(id)}/pdf${download ? "?download=1" : ""}`,
      {
        headers: {
          "x-vercel-trusted-oidc-idp-token": token, ...(authenticate ? { Cookie: `__session=${session}` } : {}),
        },
        redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
      },
    );
    const foreign = await request(invoices.foreign, false, true);
    const anonymous = await request(invoices.owned, false, false);
    if (foreign.status !== 404 || ![401, 403].includes(anonymous.status)) return false;
    const [preview, download] = await Promise.all([request(invoices.owned, false, true), request(invoices.owned, true, true)]);
    if ([preview, download].some((response) => !response.ok || response.headers.get("content-type") !== "application/pdf")) return false;
    if (download.headers.get("content-disposition") !== `attachment; filename="${invoices.number}.pdf"`) return false;
    const [first, second] = await Promise.all([preview.arrayBuffer(), download.arrayBuffer()]);
    return first.byteLength > 5 && Buffer.from(first).subarray(0, 5).toString() === "%PDF-" &&
      hash(Buffer.from(first)) === hash(Buffer.from(second));
  },
  async authenticatedHealth(hostname) {
    const token = process.env.DG_STAGING_HEALTH_OIDC_TOKEN;
    requireCheck(token, "STAGING_HEALTH_READ_IDENTITY_REQUIRED");
    const response = await fetch(`https://${hostname}/api/health/db`, {
      headers: { "x-vercel-trusted-oidc-idp-token": token },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return false;
    const body = await response.json();
    return body.ok === true && body.code === "up";
  },
  async unauthenticatedStatus(hostname) {
    const response = await fetch(`https://${hostname}/`, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    return response.status;
  },
};

async function main() {
  const [baselinePath, intentPath, outputPath] = process.argv.slice(2);
  if (baselinePath === "--provider-inputs") {
    requireCheck(process.argv.length === 4 && /^prj_[a-zA-Z0-9]+$/.test(intentPath ?? "") &&
      !["prj_RzOMts2AdqpKtbAgZ72GLKs55AJ2", "prj_zQokVJNsE1nG14fqoJRcs2SckgPo"].includes(intentPath),
      "DEDICATED_PROJECT_ID_REQUIRED");
    const target = { projectId: intentPath, teamId: "team_iPzymtvuRlJYNcgA5Fns8vgI" };
    const project = liveSources.project(target);
    requireCheck(project?.id === target.projectId && project.accountId === target.teamId &&
      project.name === STAGING.projectName && project.link == null, "VERCEL_PROJECT_UNVERIFIED");
    console.log(JSON.stringify({ projectId: target.projectId, inputMetadataSha256: await liveSources.inputs(target) }));
    return;
  }
  if (baselinePath === "--ci-only") {
    const intent = { pr: Number(intentPath), sha: outputPath };
    requireCheck(process.argv.length === 5 && sha.test(intent.sha ?? "") && Number.isSafeInteger(intent.pr) && intent.pr > 0, "INVALID_RELEASE_INTENT");
    verifyCheckout(intent.sha);
    const { pr, runs } = liveSources.ci(intent);
    console.log(JSON.stringify({ status: "ci-pass", sha: intent.sha, workflowRunIds: verifyCi(pr, runs, intent) }));
    return;
  }
  requireCheck(process.argv.length === 5 && baselinePath && intentPath && outputPath, "USAGE: baseline.json intent.json new-evidence.json");
  const trust = loadBaseline(readFileSync(baselinePath), process.env.DG_STAGING_APPROVED_BASELINE_SHA256);
  const intent = JSON.parse(readFileSync(intentPath, "utf8"));
  requireCheck(sha.test(intent.sha ?? ""), "INVALID_RELEASE_INTENT");
  verifyCheckout(intent.sha);
  const evidence = await verifyRelease(trust, intent, liveSources);
  writeFileSync(outputPath, JSON.stringify(evidence, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  console.log(evidence.status);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    const expectedError = typeof error?.message === "string" && /^[A-Z_:. a-z0-9-]{1,140}$/.test(error.message) &&
      (error.name === "StagingHold" || /^[A-Z_]+$/.test(error.message));
    const code = expectedError ? error.message : "EVIDENCE_OR_PROVIDER_RESPONSE_INVALID";
    console.error(`HOLD ${code}`);
    process.exitCode = 1;
  });
}
