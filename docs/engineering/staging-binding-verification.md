# Staging binding and retention addendum

## 8 December 2026 audit

Requirement `platform.release_engineering`. Current main was read back at
`79cc1353ff2002a8fe5587dcfd0b61a7a0c571b4`. Developer SSD and project
preflights passed. [Retention register](neon-retention-register.json) reconciles
the non-secret inventory and the 20 November dated dependency evidence.
Retirement review has no deletion authority.

The Development branch was created 2 September and archived 20 October 2026
at 07:56:53 UTC. Its parent is `br-wild-sun-a7cyzwq9`, the protected recovery
branch. This is the recorded state transition, not the last application session
or a documented reason for retirement. The environment-pairing allowlist was
introduced in `4a29b1e3` and still names `ep-round-sunset-a72e5yr8` on main.
The current local synthetic database policy explains the intended workflow,
but the precise date and rationale of the actual transition are unverified.
Tracked exact-ID searches found the allowlist and test fixtures. Sampled local
environment files showed no match. Effective Vercel values, private developer
configuration and historical migration invocations remain visibility gaps.

The Neon schema-only comparison of Development `neondb` with Production
`neondb` showed substantial drift. The diff removes both checkout admission
tables present in main migration `20261027_single_use_checkout_admission`.
Main contains 24 migration directories. The provider rejected the comparison
for `dg_preview_shared`. The comparison does not establish the applied
Prisma ledger or full main parity. A narrowly scoped, owner-approved existing
read-only metadata role or sanitised owner-exported ledger is needed to compare
only migration names, checksums and completion state against main. Use the
exact project, branch and database. Exclude migration logs, customer rows and
connection strings. Do not default to a database owner role.

## Automated verification work package

1. Approve a versioned expected tuple with the Vercel team and project, exact
   Preview path, Neon project/branch/endpoint, restricted role and grants
   digest. Approve tenant data provenance, authenticating protection and
   test-only integrations as part of the same baseline.
2. Extend the repository's existing `scripts/env-pairing.mjs` and
   `scripts/verify-env.mjs` checks. Current static Preview allowlisting uses an
   older endpoint and accepts an environment-supplied extension. That extension
   is not authoritative evidence. The deploy gate must compare with an
   owner-approved baseline, not an allowlist supplied by the deployment itself.
3. Use a scoped read-only provider identity to reconcile default, branch,
   shared and integration inputs and detect active deployment actions. Refuse
   deployment when an action is unaccounted for or effective settings cannot be
   attested. Prove account separation before the build sees credentials.
4. Validate a nonce-bound runtime receipt through an authenticated protected
   route and corroborate it with provider endpoint ownership. Compare exact
   source SHA and deploy ID. Verify tenant isolation and fail closed on unknown
   scope, live payments, outbound providers, cross-tenant reads or production
   access. Retain only non-secret identifiers and reason codes. Use the existing
   proposed evidence schema as the record format, not as proof of authenticity.
5. Demonstrate three successive protected synthetic releases against the same
   approved config digest, zero branch creation and zero manual rebindings. Add
   deliberate mismatch, stale receipt, integration override, live provider and
   role-elevation negative tests. Reuse the existing lifecycle registry and
   tests after reconciling their assumptions. No automatic cleanup.

## Decision and cleanup order

Prefer reuse of the separate Vercel and Neon staging projects. Certify
synthetic provenance, endpoint viability and explicit Preview binding, and
require that external actions cannot replace it. Start with an authenticated
owner readback of exact project scope and the external integration mapping.
If the current secret cannot be attested, obtain separate narrowly scoped
staging-only correction authority. Protect Production routing and bindings.

No deletion qualifies today. Review the archived proof/rehearsal branches and
historic certification project first. Before proposing removal, enumerate
deployment, alias, variable and workflow references, archive unique proof with
checksums, and verify an alternative restore path. A branch/endpoint ID may not
be restorable after deletion and the provider recovery window expires. Keep the
protected recovery branch and Development until dependencies are resolved and
the source allowlist can be removed in an independent approved change.
Provider changes, deploys and any deletion require separate exact owner
authority. No additional project or branch is proposed unless existing
synthetic staging cannot be certified.
