# Protected staging release verifier

Requirement `platform.release_engineering`. This read-only gate does not
deploy, renew authority, seed a database, send messages, or invoke Stripe.
Run it from an authorized clean source checkout via the established
Development Authority context. Keep approved inputs outside the application
checkout and outside any deployment upload.

## Operating procedure

1. Run exact-head CI independently using
   `node /absolute/path/to/scripts/staging-release-gate.mjs --ci-only PR SHA`.
   The unchanged SSD preflight, Git common directory, clean HEAD, GitHub PR
   provenance and latest exact-head runs of both required workflows must pass.
2. The owner approves the exact bytes of a version 1 JSON baseline and pins its
   SHA-256 through a trusted owner-controlled channel. Keep this digest and
   the signers outside the candidate's control. Set
   `DG_STAGING_APPROVED_BASELINE_SHA256` in the verifier process. Use the
   documented read-only Vercel execution identity and a scoped read-only
   Neon inventory credential supplied privately as
   `DG_STAGING_NEON_READ_TOKEN`. Do not use an owner credential as a substitute
   for missing agent access.
3. The baseline fields are `version`, `teamId`, `projectId`, `target`
   (Preview), `protection`, `neonProjectId`, `branchId`, `endpointId`,
   `role`, `grantsSha256`, `inputMetadataSha256`, `stripe`,
   `communications`, `rollbackDeploymentId`, `rollbackSha`,
   `configPublicKey` and `runtimePublicKey`. Independent Ed25519 public keys
   must identify the approved configuration and runtime evidence collectors.
   Verify the rollback candidate is known-safe before pinning it; a metadata
   lookup alone does not establish rollback suitability.
4. Run `node /absolute/path/to/scripts/staging-release-gate.mjs baseline.json intent.json new-evidence.json`.
   The intent fields are `pr`, `sha`, `releaseIntentId` and `configReceipt`.
   The receipt is a base64url encoded JSON payload and base64url signature in
   `payload` and `signature`. Sign the raw payload bytes. Its bindings and
   required check keys are defined in the verifier. A configuration collector
   must independently establish variable scope, effective endpoint, overrides,
   role grants, synthetic records, protection exceptions, payments,
   communications, scheduled/direct handler restrictions, alias preservation
   and migration-free commands. Do not sign checklists based on inference.
   Use the exact release intent for the observation.
5. Only after preflight passes, obtain separate single-attempt deployment
   authority. The deployment executor remains the approved owner path. Record
   the provider deployment ID at first submission; reconcile an ambiguous
   submission before any further authorization.
6. For post-deploy mode add `deploymentId` and `runtimeReceipt` to the intent.
   The runtime collector must use the exact protected deployment hostname and
   authenticate, independently observe the actual application DB endpoint
   and restricted session role, and run tenant-bound synthetic smoke and
   health checks. Do not use the Production-pinned runtime diagnostic. The gate
   checks receipt timing against deployment creation/readiness, looks up the
   actual deployment and tests anonymous access without credentials. After successful runtime
   attestation, the verifier calls the existing read-only synthetic database
   health route using a separately approved Preview Trusted Sources token
   supplied privately as `DG_STAGING_HEALTH_OIDC_TOKEN`. It does not mint a
   bypass or change project protection. Unknown
   provider Git source metadata is HOLD; a free-form SHA tag is insufficient.
   Successful output contains the schema-conforming acceptance record in
   `evidence` and the pinned rollback metadata separately. Output creation
   is exclusive. Errors report only redacted condition codes.

Provider settings that are not exposed to the available API require a trusted
owner-observed configuration receipt. The repository gate does not create
either signer, claim that a signed assertion is itself a measurement, connect
to PostgreSQL, or supply the authenticated runtime collector. Operational
activation requires those independently verified adapters, a pinned baseline,
authorized read identities and an approved rollback reference. Until then
the staging verdict is HOLD. Existing candidates do not contain this tooling.

## Staging decision and exact replacement proposal

Retain Neon `misty-smoke-15171208`, branch `test`
(`br-spring-river-a7tts6ek`), endpoint `ep-nameless-poetry-a7006jgc`,
subject to synthetic provenance, compute viability and restricted-role proof.
The Vercel project `prj_zQokVJNsE1nG14fqoJRcs2SckgPo` returned 404 through the
connector again. The external integration mapping is still unverified.
Prefer a new Vercel staging project if the owner cannot supply an authoritative
existing-project baseline in one readback. Preserve the legacy project.

Proposed project name `dg-platform-staging` in `digitalgate-projects`.
Leave Git-triggered deployments off. Use exact-source manual protected
Preview only, standard single-concurrency builds, `npm ci` and
`npm run build`. No Production domains, project-to-project shared credentials,
or Neon deployment actions. Pin one default Preview database Secret to the
existing synthetic endpoint with a dedicated limited runtime role.
No migration credential, branch override or unaudited custom environment.
Use Vercel Authentication for all generated deployment URLs, no exceptions.
Use sandbox Stripe or disable payments, use a sandbox communications sink
or disable outbound entirely, and refuse scheduled and direct automation.
Prove these controls before injecting application credentials or deploying.
If the present exact-head upload method cannot supply reliable provider
source provenance, qualify another approved upload method before use.

Illustrative incremental cost on the existing team, with no new seat or
paid add-on: three 10-minute Standard builds at US$0.014/minute cost
US$0.42 before credits. At Neon Launch rates, 10 CU-hours plus 0.5 GB-month
cost approximately US$1.24, excluding retained history, snapshots and network
usage. Incremental spend can be lower if available allowances cover usage.
Use actual account quotas, project limits, compute utilisation and the
existing alerts; these figures are planning examples, not a provider quote.

## Owner package and release sequence

- Approve either one complete legacy-project baseline or the named Vercel-only
  replacement scope. Approve any necessary provider settings and staging-only
  credentials separately. Assign read-only collection identities, approve
  the runtime collector design and pin its keys, and identify the initial
  trusted rollback. If there is no known-safe prior deployment, separately
  approve a bootstrap rollback policy before changing the gate.
- Keep current R1–R4 authority unchanged. Proposed standing authority after
  certification is limited to R1/R2 read-only evidence, CI and synthetic
  verification against the fixed baseline. Any deployment standing scope
  requires a separate formal governance amendment, target pinning and atomic
  one-attempt enforcement. Keep explicit owner approval for all existing
  sensitive mutations, credential changes, live finance and Production.
- Certify three distinct staging releases under the same baseline digest.
  Start with #1054 at `7125718a199d1357b1a81da84ddb33cc38889587`, followed by
  #1053 after retaining Next.js 16.4.5 and recertifying its exact head.
  Use an existing meaningful fixture or separately accepted manual-send
  candidate for the third run. Use synthetic-only accounts. Preserve the
  protected browser, database and negative side-effect evidence and compare
  branch inventories across all three releases. No rebinding or support case
  may be necessary between ordinary runs.
- Use the existing retention register. No deletion or cost savings are
  asserted. Any cleanup needs current dependency proof, preserved recovery
  evidence and exact owner authority.
