import { createHash, createPrivateKey, sign, timingSafeEqual } from "node:crypto";

import { STAGING, stagingEnvironmentIssue } from "./staging-side-effect-policy.mjs";

const requestId = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const digest = /^[a-f0-9]{64}$/;
const gitSha = /^[a-f0-9]{40}$/;
const nonce = /^[a-f0-9]{64}$/;
export function stagingTokenMatches(supplied, approved) {
  if (typeof approved !== "string" || approved.length < 32 || typeof supplied !== "string") return false;
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(supplied), hash(approved));
}

function failure(code) {
  return { status: "hold", code };
}

export function migrationLedgerDigest(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const byName = new Map();
  for (const row of rows) {
    if (typeof row?.migration_name !== "string" || !/^[a-zA-Z0-9_-]+$/.test(row.migration_name) ||
      typeof row.checksum !== "string" || !digest.test(row.checksum) || row.complete !== true ||
      byName.has(row.migration_name)) return null;
    byName.set(row.migration_name, row.checksum);
  }
  return createHash("sha256").update(JSON.stringify([...byName].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))).digest("hex");
}

export async function attestStagingRuntime({ env, challenge, readIdentity, readMigrations, cronRejected, now = Date.now() }) {
  if (env.VERCEL_ENV !== "preview" || !/^prj_[a-zA-Z0-9]+$/.test(env.DG_STAGING_PROJECT_ID ?? "") ||
    env.VERCEL_PROJECT_ID !== env.DG_STAGING_PROJECT_ID ||
    ["prj_RzOMts2AdqpKtbAgZ72GLKs55AJ2", "prj_zQokVJNsE1nG14fqoJRcs2SckgPo"].includes(env.VERCEL_PROJECT_ID) ||
    !/^dpl_[a-zA-Z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID ?? "") ||
    !/^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(env.VERCEL_URL ?? "")) return failure("DEPLOYMENT_SCOPE_UNVERIFIED");

  if (!nonce.test(challenge?.nonce ?? "") || !requestId.test(challenge?.releaseIntentId ?? "") ||
    !digest.test(challenge?.migrationSha256 ?? "") || !digest.test(challenge?.baselineSha256 ?? "") || !gitSha.test(env.VERCEL_GIT_COMMIT_SHA ?? "") ||
    challenge.sha !== env.VERCEL_GIT_COMMIT_SHA ||
    env.DG_STAGING_APPROVED_BASELINE_SHA256 !== challenge.baselineSha256) return failure("CHALLENGE_BINDING_UNVERIFIED");

  const issue = stagingEnvironmentIssue(env);
  if (issue) return failure(issue);
  if (!cronRejected) return failure("AUTOMATION_NOT_DENIED");

  let key;
  try {
    key = createPrivateKey(env.DG_STAGING_ATTESTATION_PRIVATE_KEY);
    if (key.asymmetricKeyType !== "ed25519") return failure("RUNTIME_SIGNER_UNAVAILABLE");
  } catch {
    return failure("RUNTIME_SIGNER_UNAVAILABLE");
  }

  const row = await readIdentity();
  if (!row || row.runtime_role !== STAGING.role || row.session_role !== STAGING.role ||
    row.database_name !== STAGING.database || row.marker !== "synthetic-staging-v1" ||
    row.restricted_role !== true || row.marker_persisted !== true) return failure("DATABASE_MARKER_OR_ROLE_MISMATCH");

  const migrationSha256 = migrationLedgerDigest(await readMigrations());
  if (migrationSha256 !== challenge.migrationSha256) return failure("MIGRATION_LEDGER_MISMATCH");

  const payload = Buffer.from(JSON.stringify({
    kind: "runtime-observation-v1",
    nonce: challenge.nonce, releaseIntentId: challenge.releaseIntentId, baselineSha256: challenge.baselineSha256,
    sourceSha: env.VERCEL_GIT_COMMIT_SHA, projectId: env.VERCEL_PROJECT_ID, target: "preview",
    deploymentId: env.VERCEL_DEPLOYMENT_ID, deploymentHostname: env.VERCEL_URL,
    endpointId: STAGING.endpointId, role: row.runtime_role, databaseMarker: row.marker, migrationSha256,
    stripe: "disabled", communications: "disabled", cron: "denied",
    verifiedAt: new Date(now).toISOString(),
  }));
  return { status: "pass", payload: payload.toString("base64url"), signature: sign(null, payload, key).toString("base64url") };
}
