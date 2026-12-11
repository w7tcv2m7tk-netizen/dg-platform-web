import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";

import { loadBaseline, providerInputDigest, verifyRelease } from "./staging-release-gate.mjs";

const now = Date.parse("2026-12-08T00:00:00Z");
const configKey = generateKeyPairSync("ed25519");
const runtimeKey = generateKeyPairSync("ed25519");
const pub = (key) => key.publicKey.export({ type: "spki", format: "pem" });
const hash = (value) => createHash("sha256").update(value).digest("hex");
const repository = "w7tcv2m7tk-netizen/dg-platform-web";

function signed(payload, key) {
  const bytes = Buffer.from(JSON.stringify(payload));
  return { payload: bytes.toString("base64url"), signature: sign(null, bytes, key.privateKey).toString("base64url") };
}

function fixture({ bootstrap = false } = {}) {
  const baseline = {
    version: 1, teamId: "team_iPzymtvuRlJYNcgA5Fns8vgI", projectId: "prj_Test", projectName: "dg-platform-staging", target: "preview", protection: "all",
    neonProjectId: "misty-smoke-15171208", branchId: "br-spring-river-a7tts6ek", endpointId: "ep-nameless-poetry-a7006jgc", role: "dg_staging_runtime",
    grantsSha256: "a".repeat(64), inputMetadataSha256: "b".repeat(64), stripe: "disabled", communications: "disabled",
    bootstrap, ...(!bootstrap ? { rollbackDeploymentId: "dpl_Rollback", rollbackSha: "b".repeat(40) } : {}),
    configPublicKey: pub(configKey), runtimePublicKey: pub(runtimeKey),
  };
  const bytes = JSON.stringify(baseline);
  const approvedDigest = hash(bytes);
  const trust = loadBaseline(bytes, approvedDigest);
  const intent = { pr: 42, sha: "a".repeat(40), releaseIntentId: "test-release", deploymentId: "dpl_Candidate" };
  const binding = {
    baselineSha256: approvedDigest, inputMetadataSha256: baseline.inputMetadataSha256, sourceSha: intent.sha,
    releaseIntentId: intent.releaseIntentId, teamId: baseline.teamId, projectId: baseline.projectId, target: "preview",
    neonProjectId: baseline.neonProjectId, branchId: baseline.branchId, endpointId: baseline.endpointId, role: baseline.role,
    grantsSha256: baseline.grantsSha256, stripe: "disabled", communications: "disabled",
  };
  const checks = {
    effective_database_binding: true, preview_scope_and_overrides: true, production_database_excluded: true,
    restricted_role_grants: true, synthetic_dataset: true, stripe_test_or_disabled: true,
    communications_sink_or_disabled: true, scheduled_and_direct_outbound_denied: true,
    alias_preservation: true, migration_free_build: true,
  };
  const config = { ...binding, kind: "configuration", verifiedAt: new Date(now - 180_000).toISOString(), checks };
  const runtime = {
    ...binding, kind: "runtime-observation-v1", deploymentId: intent.deploymentId,
    deploymentHostname: "synthetic.vercel.app", databaseMarker: "synthetic-staging-v1",
    stripe: "disabled", communications: "disabled", cron: "denied", migrationSha256: "d".repeat(64),
    verifiedAt: new Date(now - 20_000).toISOString(),
  };
  const run = {
    head_sha: intent.sha, event: "pull_request", repository: { full_name: repository },
    head_repository: { full_name: repository }, pull_requests: [{ number: 42 }], status: "completed", conclusion: "success",
  };
  const observed = {
    pr: { state: "open", head: { sha: intent.sha, repo: { full_name: repository } }, base: { repo: { full_name: repository } } },
    runs: {
      "checkout-release.yml": { workflow_runs: [{ ...run, path: ".github/workflows/checkout-release.yml", id: 1 }] },
      "commercial-contract.yml": { workflow_runs: [{ ...run, path: ".github/workflows/commercial-contract.yml", id: 2 }] },
    },
    project: { id: baseline.projectId, accountId: baseline.teamId, name: baseline.projectName, ssoProtection: { deploymentType: "all" } },
    branches: [{ id: baseline.branchId, project_id: baseline.neonProjectId }],
    endpoints: [{ id: baseline.endpointId, branch_id: baseline.branchId, project_id: baseline.neonProjectId, disabled: false }],
    deploy: {
      id: intent.deploymentId, teamId: baseline.teamId, projectId: baseline.projectId, target: null, readyState: "READY", alias: [],
      gitSource: { sha: intent.sha }, url: "synthetic.vercel.app", createdAt: now - 120_000, ready: now - 60_000,
    },
    unauth: 401,
    healthy: true,
    tenant: true,
    digest: baseline.inputMetadataSha256,
  };
  const sources = {
    ci: async () => observed,
    project: async () => observed.project,
    neon: async () => observed,
    deployment: async (_, id) => id === baseline.rollbackDeploymentId
      ? { ...observed.deploy, id, gitSource: { sha: baseline.rollbackSha } }
      : observed.deploy,
    unauthenticatedStatus: async () => observed.unauth,
    authenticatedHealth: async () => observed.healthy,
    tenantSmoke: async () => observed.tenant,
    inputs: async () => observed.digest,
    migrationDigest: () => "d".repeat(64),
    runtimeObservation: async (_, { nonce }) => ({ status: "pass", ...signed({ nonce, ...runtime }, runtimeKey) }),
  };
  return {
    trust, intent, config, runtime, observed, bytes, approvedDigest,
    run: () => verifyRelease(trust, {
      ...intent, configReceipt: signed(config, configKey),
    }, sources, now),
    pre: () => verifyRelease(trust, {
      pr: intent.pr, sha: intent.sha, releaseIntentId: intent.releaseIntentId, configReceipt: signed(config, configKey),
    }, sources, now),
  };
}

test("preflight and runtime success use different evidence and exclude secrets", async () => {
  const f = fixture();
  const pre = await f.pre();
  assert.equal(pre.status, "preflight-pass");
  assert.equal(pre.evidence.deployment, undefined);
  const result = await f.run();
  assert.equal(result.status, "runtime-pass");
  assert.equal(result.evidence.source.sha, f.intent.sha);
  assert.equal(result.evidence.database.productionAccess, false);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE KEY|PUBLIC KEY|postgres:\/\//);
});

test("rejects an unapproved baseline digest", () => {
  assert.throws(() => loadBaseline(fixture().bytes, "f".repeat(64)), /BASELINE_DIGEST_NOT_APPROVED/);
});

test("rejects the known Production project even with an approved digest", () => {
  for (const change of [
    { projectId: "prj_RzOMts2AdqpKtbAgZ72GLKs55AJ2" },
    { neonProjectId: "gentle-sky-35028642" },
  ]) {
    const f = fixture();
    const bytes = JSON.stringify({ ...JSON.parse(f.bytes), ...change });
    assert.throws(() => loadBaseline(bytes, hash(bytes)), /PRODUCTION_IDS_FORBIDDEN/);
  }
});

for (const [label, change, error] of [
  ["latest CI is pending", f => f.observed.runs["checkout-release.yml"].workflow_runs[0].status = "in_progress", /EXACT_HEAD_CI_REQUIRED/],
  ["wrong source repo", f => f.observed.pr.head.repo.full_name = "other/repo", /PR_SOURCE_MISMATCH/],
  ["overrides unknown", f => delete f.config.checks.preview_scope_and_overrides, /preview_scope_and_overrides/],
  ["live Stripe not excluded", f => f.runtime.stripe = "live", /ATTESTATION_BINDING_MISMATCH/],
  ["outbound automation not excluded", f => f.runtime.cron = "enabled", /ATTESTATION_BINDING_MISMATCH/],
  ["runtime role mismatch", f => f.runtime.role = "wrong", /ATTESTATION_BINDING_MISMATCH/],
  ["stale config", f => f.config.verifiedAt = new Date(now - 3 * 3_600_000).toISOString(), /ATTESTATION_STALE/],
  ["stale for deployment", f => f.config.verifiedAt = new Date(now - 20 * 60_000).toISOString(), /ATTESTATION_DEPLOYMENT_ORDER_UNVERIFIED/],
  ["unexpected branch", f => f.observed.branches.push({ id: "br-unexpected" }), /NEON_BRANCH_DRIFT/],
  ["endpoint disabled", f => f.observed.endpoints[0].disabled = true, /NEON_ENDPOINT_DRIFT/],
  ["protection drift", f => f.observed.project.ssoProtection = null, /PREVIEW_PROTECTION_UNVERIFIED/],
  ["failed authenticated health", f => f.observed.healthy = false, /AUTHENTICATED_STAGING_HEALTH_FAILED/],
  ["anonymous access", f => f.observed.unauth = 200, /UNAUTHENTICATED_PREVIEW_NOT_REJECTED/],
  ["provider metadata drift", f => f.observed.digest = "c".repeat(64), /PROVIDER_INPUT_DRIFT/],
  ["unexpected alias", f => f.observed.deploy.alias.push("legacy.vercel.app"), /DEPLOYMENT_ALIAS_STATE_UNVERIFIED/],
  ["unexpected action", f => f.observed.deploy.integrationActions = [{}], /UNEXPECTED_DEPLOYMENT_INTEGRATION_ACTION/],
  ["tenant smoke failed", f => f.observed.tenant = false, /SYNTHETIC_TENANT_SMOKE_FAILED/],
  ["drifted migration ledger", f => f.runtime.migrationSha256 = "e".repeat(64), /ATTESTATION_BINDING_MISMATCH/],
  ["wrong runtime nonce", f => f.runtime.nonce = "b".repeat(64), /ATTESTATION_BINDING_MISMATCH/],
  ["deployment source unknown", f => delete f.observed.deploy.gitSource, /DEPLOYMENT_IDENTITY_OR_PROVENANCE_UNVERIFIED/],
  ["deployment custom environment", f => f.observed.deploy.customEnvironmentId = "env_other", /DEPLOYMENT_IDENTITY_OR_PROVENANCE_UNVERIFIED/],
  ["signature tampered", f => f.trust.runtimeKey = configKey.publicKey, /ATTESTATION_SIGNATURE_INVALID/],
]) {
  test(`blocks ${label}`, async () => {
    const f = fixture();
    change(f);
    await assert.rejects(f.run(), error);
  });
}

test("explicit bootstrap requires no previous deployment and identifies quarantine", async () => {
  const f = fixture({ bootstrap: true });
  assert.deepEqual((await f.pre()).rollback, { mode: "quarantine-without-alias" });
  assert.deepEqual((await f.run()).rollback, { mode: "quarantine-without-alias" });
});

test("project metadata fingerprints scopes, not values, and rejects missing or conflicting evidence", () => {
  const row = { id: "v1", key: "DATABASE_URL", type: "sensitive", target: ["preview"], updatedAt: 1000, value: "synthetic" };
  const integrations = { configurations: [] };
  const good = providerInputDigest({ envs: [row] }, integrations);
  assert.equal(providerInputDigest({ envs: [{ ...row, value: "ignored" }] }, integrations), good);
  assert.notEqual(providerInputDigest({ envs: [{ ...row, updatedAt: 1010 }] }, integrations), good);
  assert.throws(() => providerInputDigest({}, integrations), /PROVIDER_INPUT_METADATA_UNAVAILABLE/);
  assert.throws(() => providerInputDigest({ envs: [row, { ...row, gitBranch: "override" }] }, integrations), /PREVIEW_DATABASE_SCOPE_NOT_DEDICATED/);
});
