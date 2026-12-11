import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readManifest, validateManifest, reviewedIdentityMetadataSql, reviewedStagingAttestationSql } from "./security/runtime-role-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("generated manifest and SQL are current", () => {
  const result = spawnSync(process.execPath, ["scripts/security/generate-runtime-role-manifest.mjs", "--check"], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test("manifest passes static coverage and boundary validation", () => {
  const manifest = readManifest(root);
  assert.deepEqual(validateManifest(root, manifest), []);
  assert.equal(Object.keys(manifest.tables).length, 83);
  assert.ok(manifest.requiredModules.includes("CRM"));
  assert.ok(manifest.requiredModules.includes("Business Brain"));
  assert.ok(manifest.requiredModules.includes("Checkout"));
});

test("transaction advisory lock is a reviewed PostgreSQL function, not an application relation", () => {
  const coordinator = readFileSync(path.join(root, "packages/platform-core/src/billing/checkout-coordinator.ts"), "utf8");
  assert.match(coordinator, /pg_advisory_xact_lock/);
  assert.doesNotMatch(coordinator, /SELECT id FROM organisations[^\n]*FOR UPDATE/);
  assert.equal(readManifest(root).tables.pg_advisory_xact_lock, undefined);
  assert.deepEqual(validateManifest(root, readManifest(root)), []);
});

test("checkout admission authority remains column-limited and append-only", () => {
  const manifest = readManifest(root);
  assert.deepEqual(manifest.tables.platform_checkout_admissions.privileges, ["SELECT"]);
  assert.deepEqual(manifest.tables.platform_checkout_admissions.columnPrivileges.UPDATE, ["attempt_id"]);
  assert.deepEqual(manifest.tables.platform_checkout_admission_audit.privileges, ["SELECT"]);
  assert.deepEqual(manifest.tables.platform_checkout_creation_gate.privileges, ["SELECT"]);
  assert.deepEqual(manifest.tables.platform_checkout_creation_gate.columnPrivileges.UPDATE, ["last_admission_expires_at"]);
  assert.ok(manifest.excludedRelations._prisma_migrations);
  assert.ok(manifest.excludedRelations.playing_with_neon);
  assert.ok(manifest.deniedSequences.playing_with_neon_id_seq);
});

test("manifest rejects a migration-ledger grant", () => {
  const manifest = structuredClone(readManifest(root));
  manifest.tables._prisma_migrations = { module: "Platform", privileges: ["SELECT"], columnPrivileges: {}, rationale: "bad" };
  const errors = validateManifest(root, manifest);
  assert.ok(errors.some((error) => error.includes("_prisma_migrations")));
});

test("manifest rejects granting an explicitly excluded relation", () => {
  const manifest = structuredClone(readManifest(root));
  manifest.tables.playing_with_neon = { module: "Platform", privileges: ["SELECT"], columnPrivileges: {}, rationale: "bad" };
  const errors = validateManifest(root, manifest);
  assert.ok(errors.some((error) => error.includes("playing_with_neon")));
});

test("manifest requires the Neon sample relation and sequence to be explicitly classified", () => {
  const manifest = structuredClone(readManifest(root));
  delete manifest.excludedRelations.playing_with_neon;
  delete manifest.deniedSequences.playing_with_neon_id_seq;
  const errors = validateManifest(root, manifest);
  assert.ok(errors.some((error) => error.includes("playing_with_neon must be explicitly excluded")));
  assert.ok(errors.some((error) => error.includes("playing_with_neon_id_seq")));
});

test("manifest rejects prohibited table privileges", () => {
  const manifest = structuredClone(readManifest(root));
  manifest.tables.organisations.privileges.push("TRUNCATE");
  const errors = validateManifest(root, manifest);
  assert.ok(errors.some((error) => error.includes("TRUNCATE")));
});

test("manifest rejects missing schema coverage", () => {
  const manifest = structuredClone(readManifest(root));
  delete manifest.tables.organisations;
  const errors = validateManifest(root, manifest);
  assert.ok(errors.some((error) => error.includes("schema table missing from manifest: organisations")));
});

test("role creation package uses one LOGIN role and contains no inline secret", () => {
  const sql = readFileSync(path.join(root, "scripts/sql/production-runtime-role-create.sql"), "utf8");
  const packageDoc = readFileSync(path.join(root, "docs/security/PRODUCTION-RUNTIME-ROLE-PACKAGE.md"), "utf8");
  assert.match(sql, /CREATE ROLE dg_app_runtime LOGIN/);
  assert.match(sql, /NOINHERIT/);
  assert.doesNotMatch(sql, /PASSWORD\s+['":]/i);
  assert.match(packageDoc, /one non-owner LOGIN role/i);
  assert.match(packageDoc, /supersedes.*NOLOGIN/i);
});

test("operator-only schema remediation is not treated as runtime SQL", () => {
  const manifest = readManifest(root);
  assert.ok(manifest.operatorOnly.some((entry) => entry.path === "src/lib/remediate-991-physical.ts"));
  assert.ok(manifest.operatorOnly.some((entry) => entry.path === "packages/platform-core/src/billing/legacy-app-entitlement-reconciliation.ts"));
});

for (const table of ["platform_checkout_admissions", "platform_checkout_admission_audit", "platform_checkout_creation_gate", "ai_worker_provisioning_receipts"]) {
  for (const operation of ["SELECT", "INSERT", "UPDATE", "REFERENCES"]) {
    test(`manifest rejects unexpected ${operation} columns on ${table}`, () => {
      const manifest = structuredClone(readManifest(root));
      manifest.tables[table].columnPrivileges[operation] = ["forged_authority"];
      assert.ok(validateManifest(root, manifest).some(error => error.includes(table)));
    });
  }
}
for (const [name, mutate] of [
  ["excluded relation escape", m => { m.excludedRelations.unreviewed_table = "forged exclusion"; }],
  ["privileged role policy", m => { m.policy.allowRoleMemberships = true; }],
  ["removed deny list", m => { m.prohibitedTablePrivileges = []; }],
  ["audit execute", m => { m.functions.audit_platform_checkout_admission.runtimeExecute = true; }],
  ["sequence escalation", m => { m.sequences.support_messages_id_seq.privileges.push("UPDATE"); }],
  ["receipt table UPDATE", m => { m.tables.ai_worker_provisioning_receipts.privileges.push("UPDATE"); }],
]) test(`manifest rejects ${name}`, () => {
  const manifest = structuredClone(readManifest(root)); mutate(manifest);
  assert.notDeepEqual(validateManifest(root, manifest), []);
});

test("provisioning receipt authority is explicit and identity is immutable", () => {
  const {privileges, columnPrivileges} = readManifest(root).tables.ai_worker_provisioning_receipts;
  assert.deepEqual(privileges, ["SELECT"]);
  assert.deepEqual(columnPrivileges.INSERT, ["nonce", "fingerprint", "window_id", "operation", "outcome"]);
  assert.deepEqual(columnPrivileges.UPDATE, ["outcome", "worker_id", "deployment_id", "completed_at"]);
});

test("repair publication branch has explicit deployment suppression", () => {
  const config=JSON.parse(readFileSync(path.join(root,"vercel.json"),"utf8"));
  assert.equal(config.git.deploymentEnabled["fix/checkout-security-p1-20261027"],false);
  assert.equal(config.git.deploymentEnabled["fix/single-use-checkout-admission-20261027"],false);
  assert.notEqual(config.git.deploymentEnabled.main,false);
});


test("absent diagnostic endpoint cannot gain a raw SQL exemption",()=>{
 assert.equal(reviewedIdentityMetadataSql("src/lib/unrelated.ts","SELECT 1"),false);
});

test("staging attestation classifies only the reviewed reads at the Preview route", (t) => {
  const route = "src/app/api/v1/operator/staging-runtime-attestation/route.ts";
  const source = readFileSync(path.join(root, route), "utf8");
  const queries = [...source.matchAll(/`([\s\S]*?)`/g)].map((match) => match[1].trim());
  assert.equal(queries.length, 2);
  for (const query of queries) {
    assert.equal(reviewedStagingAttestationSql(route, query), true);
    assert.equal(reviewedStagingAttestationSql("src/lib/production-reader.ts", query), false);
    assert.equal(reviewedStagingAttestationSql(route, query + "; SET ROLE postgres"), false);
  }
  assert.equal(reviewedStagingAttestationSql(route, "SELECT * FROM public._prisma_migrations"), false);
  assert.equal(reviewedStagingAttestationSql(route, "GRANT SELECT ON public._prisma_migrations TO runtime"), false);
  const manifest = readManifest(root);
  assert.ok(manifest.excludedRelations._prisma_migrations);
  assert.equal(manifest.tables._prisma_migrations, undefined);

  const fixture = mkdtempSync(path.join(tmpdir(), "dg-runtime-policy-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const dir of ["src/lib", "packages", "workers"]) {
    mkdirSync(path.join(fixture, dir), { recursive: true });
  }
  symlinkSync(path.join(root, "packages/database"), path.join(fixture, "packages/database"));
  writeFileSync(path.join(fixture, "src/lib/production-reader.ts"), source);
  const errors = validateManifest(fixture, manifest);
  for (const relation of ["pg_auth_members", "pg_db_role_setting", "pg_roles", "pg_database", "_prisma_migrations"]) {
    assert.ok(errors.includes(`runtime references table not in manifest: ${relation}`), relation);
  }
  assert.ok(errors.some((error) => error.startsWith(
    "runtime DDL/privilege statement outside operator-only paths: src/lib/production-reader.ts:",
  )));
});
