import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import test from "node:test";
import { attestStagingRuntime, migrationLedgerDigest, stagingTokenMatches } from "../src/lib/staging-runtime-attestation.mjs";
import { isDedicatedStagingPreview, stagingEnvironmentIssue } from "../src/lib/staging-side-effect-policy.mjs";

const key = generateKeyPairSync("ed25519");
const baseline = "a".repeat(64);
const sha = "b".repeat(40);
function fixture() {
  const env = {
    VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_Test", DG_STAGING_PROJECT_ID: "prj_Test",
    VERCEL_DEPLOYMENT_ID: "dpl_Test", VERCEL_URL: "synthetic.vercel.app", VERCEL_GIT_COMMIT_SHA: sha,
    DG_STAGING_APPROVED_BASELINE_SHA256: baseline, DG_STAGING_ATTESTATION_ENABLED: "true",
    DATABASE_URL: "postgresql://dg_staging_runtime:fixture@ep-nameless-poetry-a7006jgc-pooler.ap-southeast-2.aws.neon.tech/neondb?sslmode=require",
    DG_STAGING_ATTESTATION_PRIVATE_KEY: key.privateKey.export({ type: "pkcs8", format: "pem" }),
  };
  const row = {
    runtime_role: "dg_staging_runtime", session_role: "dg_staging_runtime", database_name: "neondb",
    marker: "synthetic-staging-v1", marker_persisted: true, restricted_role: true,
  };
  const migrations = [{ migration_name: "20000101_synthetic", checksum: "d".repeat(64), complete: true }];
  const challenge = { migrationSha256: migrationLedgerDigest(migrations), nonce: "c".repeat(64), baselineSha256: baseline, releaseIntentId: "fixture", sha };
  let queries = 0;
  const run = () => attestStagingRuntime({ env, challenge, cronRejected: true, readMigrations: async () => migrations, readIdentity: async () => {
    queries++;
    return row;
  } });
  return { env, row, challenge, migrations, run, queries: () => queries };
}
test("signs only measured synthetic runtime identity and challenge", async () => {
  const f = fixture();
  const result = await f.run();
  assert.equal(result.status, "pass");
  const payload = Buffer.from(result.payload, "base64url");
  assert.ok(verify(null, payload, key.publicKey, Buffer.from(result.signature, "base64url")));
  assert.equal(JSON.parse(payload).nonce, f.challenge.nonce);
  assert.equal(JSON.parse(payload).deploymentId, "dpl_Test");
  assert.doesNotMatch(payload.toString(), /postgresql|PRIVATE KEY/);
  assert.equal(f.queries(), 1);
});
for (const [label, overrides, code] of [
  ["production target", { VERCEL_ENV: "production" }, "DEPLOYMENT_SCOPE_UNVERIFIED"],
  ["legacy staging project", { VERCEL_PROJECT_ID: "prj_zQokVJNsE1nG14fqoJRcs2SckgPo", DG_STAGING_PROJECT_ID: "prj_zQokVJNsE1nG14fqoJRcs2SckgPo" }, "DEPLOYMENT_SCOPE_UNVERIFIED"],
  ["wrong source", { VERCEL_GIT_COMMIT_SHA: "c".repeat(40) }, "CHALLENGE_BINDING_UNVERIFIED"],
  ["production DB", { DATABASE_URL: "postgresql://dg_staging_runtime:x@ep-bold-tree-a7bny92m.ap-southeast-2.aws.neon.tech/neondb?sslmode=require" }, "DATABASE_CONNECTION_UNVERIFIED"],
  ["migration credential", { DIRECT_URL: "synthetic" }, "DATABASE_CONNECTION_UNVERIFIED"],
  ["Stripe", { STRIPE_SECRET_KEY: "synthetic" }, "PAYMENT_OR_OUTBOUND_CREDENTIAL_PRESENT"],
  ["email", { RESEND_API_KEY: "synthetic" }, "PAYMENT_OR_OUTBOUND_CREDENTIAL_PRESENT"],
  ["cron", { CRON_SECRET: "synthetic" }, "AUTOMATION_NOT_DENIED"],
]) {
  test(`blocks ${label} before PostgreSQL access`, async () => {
    const f = fixture();
    Object.assign(f.env, overrides);
    assert.deepEqual(await f.run(), { status: "hold", code });
    assert.equal(f.queries(), 0);
  });
}
test("requires the actual role and persisted synthetic marker", async () => {
  for (const changed of [{ session_role: "owner" }, { restricted_role: false }, { marker_persisted: false }]) {
    const f = fixture();
    Object.assign(f.row, changed);
    assert.equal((await f.run()).code, "DATABASE_MARKER_OR_ROLE_MISMATCH");
  }
});
test("Preview guard excludes Production and token auth rejects short or unequal inputs", () => {
  const f = fixture();
  assert.equal(isDedicatedStagingPreview(f.env), true);
  assert.equal(isDedicatedStagingPreview({ ...f.env, VERCEL_ENV: "production" }), false);
  assert.equal(stagingEnvironmentIssue({ ...f.env, RESEND_API_KEY: "test" }), "PAYMENT_OR_OUTBOUND_CREDENTIAL_PRESENT");
  assert.equal(stagingTokenMatches("x", "x"), false);
  assert.equal(stagingTokenMatches("x".repeat(32), "x".repeat(32)), true);
  assert.equal(stagingTokenMatches("y".repeat(32), "x".repeat(32)), false);
});

test("fails closed if the scoped Prisma ledger drifts or contains unfinished migrations", async () => {
  const f = fixture();
  f.migrations[0].complete = false;
  assert.equal((await f.run()).code, "MIGRATION_LEDGER_MISMATCH");
});
