import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

// Execute the actual production module. Only its I/O dependencies are replaced.
// No Prisma client or provider connection is loaded in this test process.
const target = new URL("../packages/platform-core/src/notifications/index.ts", import.meta.url);
const original = readFileSync(target, "utf8");
let client;
let variant = original;
let serial = 0;
const dbUrl = "notification-test:database";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@dg/database") return { url: dbUrl, shortCircuit: true };
    if (context.parentURL?.startsWith(target.href) && specifier === "../events")
      return { url: "notification-test:events", shortCircuit: true };
    if (context.parentURL?.startsWith(target.href) && specifier === "../leads/inbox-href")
      return { url: "notification-test:href", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === dbUrl) return { format: "module", source: "export const prisma = globalThis.__notificationFixture;", shortCircuit: true };
    if (url === "notification-test:events") return { format: "module", source: "export const platformEvents = { subscribe() {} };", shortCircuit: true };
    if (url === "notification-test:href") return { format: "module", source: "export function enquiryRecordHref() { throw new Error('unexpected link operation'); }", shortCircuit: true };
    if (url.startsWith(target.href)) return { format: "module", source: stripTypeScriptTypes(variant), shortCircuit: true };
    return next(url, context);
  },
});

// General scalar/AND/OR/in matcher, with expectations defined independently below.
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") return value.some(item => matches(row, item));
    if (key === "AND") return value.every(item => matches(row, item));
    if (value && typeof value === "object") {
      assert.deepEqual(Object.keys(value), ["in"], "unrecognised fixture predicate");
      return value.in.includes(row[key]);
    }
    return row[key] === value;
  });
}
const seeds = () => [
  { id: "own", organisationId: "A", recipientUserId: "alice", readAt: null },
  { id: "global", organisationId: "A", recipientUserId: null, readAt: null },
  { id: "other-user", organisationId: "A", recipientUserId: "bob", readAt: null },
  { id: "other-tenant", organisationId: "B", recipientUserId: "alice", readAt: null },
  { id: "other-global", organisationId: "B", recipientUserId: null, readAt: null },
  { id: "already-read", organisationId: "A", recipientUserId: "alice", readAt: new Date(0) },
];
let rows;
let calls;
client = { notification: { async updateMany({ where, data }) {
  calls++;
  const selected = rows.filter(row => matches(row, where));
  selected.forEach(row => Object.assign(row, data));
  return { count: selected.length };
} } };
globalThis.__notificationFixture = client;
process.env.DATABASE_URL = "postgresql://fixture:fixture@127.0.0.1:1/notification_fixture";
async function load(source = original) {
  rows = seeds(); calls = 0; variant = source;
  return (await import(`${target.href}?case=${serial++}`)).markNotificationsRead;
}
async function verify(input, expected, source = original) {
  const fn = await load(source);
  const before = rows.map(row => ({ ...row }));
  const result = await fn({ organisationId: "A", ...input });
  assert.equal(result.updated, expected.length);
  assert.deepEqual(rows.filter(row => row.readAt?.getTime() !== before.find(b => b.id === row.id).readAt?.getTime()).map(row => row.id).sort(), [...expected].sort());
  for (const row of rows.filter(row => !expected.includes(row.id))) assert.deepEqual(row, before.find(b => b.id === row.id));
}
for (const [name, input, expected] of [
  ["mark-all excludes other tenants and recipients", { recipientUserId: "alice", all: true }, ["own", "global"]],
  ["explicit IDs exclude other tenants and recipients", { recipientUserId: "alice", ids: seeds().map(r => r.id) }, ["own", "global"]],
  ["forged cross-tenant IDs cannot mutate", { recipientUserId: "alice", ids: ["other-tenant", "other-global"] }, []],
  ["other recipient IDs cannot mutate", { recipientUserId: "alice", ids: ["other-user"] }, []],
  ["missing recipient mark-all touches only global", { all: true }, ["global"]],
  ["missing recipient explicit IDs touch only global", { ids: seeds().map(r => r.id) }, ["global"]],
  ["unknown recipient cannot access private messages", { recipientUserId: "mallory", all: true }, ["global"]],
  ["already-read timestamps stay unchanged", { recipientUserId: "alice", ids: ["already-read"] }, []],
  ["empty IDs do not issue update", { recipientUserId: "alice", ids: [] }, []],
]) test(name, async () => { await verify(input, expected); if (input.ids?.length === 0) assert.equal(calls, 0); });
test("duplicate delivery is a no-op", async () => {
  const fn = await load();
  assert.equal((await fn({ organisationId: "A", recipientUserId: "alice", all: true })).updated, 2);
  const saved = structuredClone(rows);
  assert.equal((await fn({ organisationId: "A", recipientUserId: "alice", all: true })).updated, 0);
  assert.deepEqual(rows, saved);
});
for (const [name, source] of [
  ["recipient filters removed", original.replaceAll("...recipientWhere,", "")],
  ["organisation predicates removed", original.replaceAll("organisationId: input.organisationId,", "")],
]) test(`independent negative control detects ${name}`, async () => {
  assert.notEqual(source, original, "mutation must apply");
  await assert.rejects(verify({ recipientUserId: "alice", all: true }, ["own", "global"], source), { name: "AssertionError" });
  await assert.rejects(verify({ recipientUserId: "alice", ids: seeds().map(r => r.id) }, ["own", "global"], source), { name: "AssertionError" });
});
