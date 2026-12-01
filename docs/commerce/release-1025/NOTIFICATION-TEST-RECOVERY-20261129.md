# Notification recipient security-test recovery — 29 November 2026

Requirements: existing `platform.auth` tenant/actor boundaries; preserve the original notification mark-read contract. No new business capability or historical approval is inferred.

## Provenance and scope

Frozen parent: 567d79407f086cb156333ddea1432d80a6c69f82. Isolated SSD branch fix/notification-test-recovery-20261129. The missing test is restored byte-for-byte from 05f9ad9ab39c6c9036ba180ae99196dbf3758ccc (test(core): cover notification recipient isolation). Its SHA-256 is 7d11ae9834cd039fda41aee2c3733ad7dbcc38525a0d5637563b399af02e2207. Underlying fix provenance: 221c9de6fdee7fb88e07f73b32f7c22a8f1de8cc. This history establishes the original code contract, not a new owner acceptance.

Both mark-all and explicit-ID updates must retain organisation equality, unread-only filtering and recipient restriction to global notifications or the supplied actor. Missing actor may only touch global records. Other actors/tenants and existing read timestamps remain unchanged.

Original source-text test retained; new test-notification-recipient-behaviour.mjs executes the actual production module with database/event dependencies intercepted. It verifies positive and forbidden record updates, missing/unknown actor, no-op/duplicate behaviour and deliberate removal of tenant/recipient predicates on both update paths. Mandatory security runner includes both tests. No production runtime, schema, pricing or provider changes.

## Local verification

Focused notification/review/contact tests: 17/17 PASS. Full affected security suite: 98/98 PASS under OS network denial and a clean environment. Changed-test lint PASS; TypeScript --noEmit --incremental false PASS. Original hash independently checked; separate reviewer found no P0/P1/P2 defect in test changes and independently derived expected negative-control failures. These are synthetic predicate-store tests, not PostgreSQL, hosted API or Production certification. Tests rely on default sequential per-file execution, preserved by the runner.

One bounded full npm run build (including prebuild) PASS, exit 0, 458/458 pages. OS network denial and a clean credential-free environment applied to the entire process tree; no provider or remote database access possible. Warnings: typeless modules, middleware deprecation, custom cache headers, and dynamic-render diagnostics for routes using headers; these did not fail the build. This proves the isolated local path, not a secret-bearing hosted build or database readiness. No provider credentials or remote database environment supplied. PR #1053 and frozen original worktree remain unchanged. Publication/update of PR #1053 requires owner review and separate remote approval; deploying this repair would require approving its new exact commit, not silently substituting it for the parent.

## Owner-only Preview database verification — preparation, not execution

Prefer Vercel/provider non-secret attestation of the selected Preview variable records, branch-specific precedence and effective endpoint. Target only digitalgate-projects / dg-checkout-verification-20261012 / prj_zQokVJNsE1nG14fqoJRcs2SckgPo. Intended Neon project misty-smoke-15171208, branch test / br-spring-river-a7tts6ek.

The metadata-only inspection found Preview Secret DATABASE_URL and Preview Config DG_NEON_ENV/DG_NEON_PREVIEW_ENDPOINTS. p0-acceptance-ea88c25 is a separate custom environment. Shared tab showed only AI_GATEWAY_API_KEY, not a database variable. This does not prove captured binding or all override precedence. No hidden value was inspected. Source Prisma datasource uses DATABASE_URL.

If no provider attestation exists, obtain separate approval for an owner-only private inspection/comparison, then:

1. Stop all agent browser automation, screen/terminal capture and session recording before revealing anything. Do not paste, photograph, screenshot, hash, export or download secrets. Codex/DeepSeek must not observe the private step.
2. Owner selects exact project, Preview and intended release branch; privately identifies effective DATABASE_URL and any database/branch/shared overrides. Compare hostname only against the existing staging compute, then independently map that compute to the intended Neon project/branch using provider metadata. Do not connect, open Tables/SQL Editor or wake the branch. Custom environment and Preview must not be confused.
3. If Vercel Secret type cannot be inspected through a supported interface, STOP. Do not use devtools, hidden endpoints, environment exports or the original credential as supposed proof of the stored value. Request provider-side non-secret binding attestation. Any owner-local secret-bearing API comparison or configuration replacement needs separate explicit approval and a reviewed procedure; neither is authorised here.
4. Close every private view before returning agent control. Report only project/Preview/branch scope, non-secret endpoint/project/branch match PASS/STOP, override disposition and observation time. No value/fragment/hash or screenshot. This proves configuration intent, not actual PostgreSQL session identity.

No private inspection is authorised by this document. No database access, setting/credential changes, deployment or alias reassignment. Fresh owner deployment authority must be issued only after remaining configuration/build/source-acceptance gates close. Production HOLD.
