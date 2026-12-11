# Dedicated DigitalGate staging provisioning package

**Approval boundary:** Architecture and repository preparation are approved. The
operations below are proposals to execute only after owner authority for each
mutating scope. Do not use the legacy project's credentials as a source. The
restricted connector returned no matching project for this name on 8 December
2026. Confirm name availability in the authenticated owner team view before
creating anything.

## One owner package, separately scoped operations

1. **Vercel project and controls.** In Vercel, switch to
   `digitalgate-projects` (`team_iPzymtvuRlJYNcgA5Fns8vgI`). Create one empty
   Next.js project named `dg-platform-staging`, or use the guarded
   `vercel project add dg-platform-staging --scope digitalgate-projects` only
   if the guard dry-run confirms the documented and explicitly authorized
   project scope. Prefer the owner dashboard when the read-only agent identity
   lacks capability. Capture the new `prj_…` ID and project name. No repository
   import, no domain, no build submission. In **Settings → Git**, keep the
   repository disconnected and confirm no hooks. The GitHub repository stays
   the source and CI authority. In **Settings → Build and Deployment**, set
   root to repository root, Next.js, Node 24, install `npm ci`, build
   `npm run build`, one Standard build at a time, no migration command.
   In **Settings → Deployment Protection**, enable Vercel Authentication for
   **All Deployments**, without exceptions. Scope operator and approved
   Trusted Sources access to the dedicated Preview. In **Domains**, keep only
   the provider-generated hostname and add no custom aliases. No live domain
   transfer, route or settings change on either existing Vercel project.
2. **Integrations and isolation.** In the team **Integrations → Neon → Manage**
   and staging **Storage / Projects**, confirm that no existing team-wide Neon
   installation maps a resource or deployment action to the new project.
   If it does, request a separate exact new-project exclusion and verify no
   other project changes. Do not edit a global install if the provider cannot
   preserve existing Production mapping. Capture the exact installation IDs,
   project membership and action state with no secrets. Absence of a Storage
   resource by itself is insufficient. Submit no deployment while unknown.
3. **Neon readback and restricted role.** In the Neon project picker, open
   `misty-smoke-15171208 → Branches → test`
   (`br-spring-river-a7tts6ek`) and the compute
   `ep-nameless-poetry-a7006jgc`. Confirm `neondb`, endpoint viability,
   synthetic-only lineage and current schema/migration compatibility. Confirm
   no Production-derived rows, customer communications credentials or live
   provider connector data. If needed, separately authorize only synthetic
   seed or schema repair against the exact staging branch after a reviewed
   diff and a recovery checkpoint. Never generate a new branch by default.
   The separate role change must create or validate `dg_staging_runtime`:
   no superuser, bypass-RLS, replication, create role/database/schema,
   elevated memberships or Production access. Apply only the application
   grants reviewed for this exact candidate, including SELECT on the Prisma
   ledger. The role-in-database setting `dg.environment=synthetic-staging-v1`
   must be persisted for that exact role in `neondb`. Capture its existence
   and approved grants digest, with no password. Keep migration identity
   separate and unavailable to Vercel.
4. **Environment Variables.** Create the following only in the new project
   under **Settings → Environment Variables**, with **Preview** as the
   sole target, all branches, no linked shared entry and no integration
   ownership. Use normal operator-private provider entry for Secrets.

   - `DATABASE_URL` (Secret): pooled or direct DNS for exactly the approved
     endpoint in Sydney, `neondb`, `dg_staging_runtime`, `sslmode=require`.
   - `DG_STAGING_PROJECT_ID`: newly created project ID.
   - `DG_STAGING_ATTESTATION_ENABLED=true`.
   - `DG_STAGING_APPROVED_BASELINE_SHA256`: final owner-approved baseline
     digest. Create this scoped record before taking the metadata fingerprint.
     Updating its value does not change its fingerprint, but runtime must
     match the final digest exactly.
   - `DG_STAGING_ATTESTATION_PRIVATE_KEY` (Secret): dedicated Ed25519 PKCS#8
     PEM for this staging runtime. The public key is pinned in the approved
     baseline. Use a different owner-controlled key for configuration evidence.
   - `DG_STAGING_ATTESTATION_TOKEN` (Secret): dedicated random secret of at
     least 32 characters. The read-only collector receives it through the
     authorized secret channel, outside the source tree.
   - `DG_NEON_ENV=preview`, `DG_NEON_PREVIEW_ENDPOINTS=ep-nameless-poetry-a7006jgc`
     for the existing pairing check.
   - Configure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`
     for an isolated Clerk test instance only. Create two synthetic tenants
     and two synthetic invoices for read-only owner and cross-tenant checks.
     Use only application origins belonging to the new staging project.

   Enable provider system environment variables and verify
   `VERCEL_PROJECT_ID`, `VERCEL_DEPLOYMENT_ID`, `VERCEL_ENV`, `VERCEL_URL`
   and trusted `VERCEL_GIT_COMMIT_SHA` are supplied by Vercel. Do not create
   application variables shadowing them. Leave Stripe credentials, Connect,
   Resend, SMTP, telephony, customer-facing OAuth grants, cron secrets,
   unpooled/direct migration URLs and shared Production credentials absent.
   First baseline uses **disabled** outcomes for payments and outbound, rather
   than any test-provider exceptions. The application's dedicated Preview
   guard rejects populated known payment/outbound credentials or CRON_SECRET
   before request handlers. Owner evidence must additionally exclude stored
   connector credentials and any unrelated scheduler, queue or outbound route.
5. **Read-only collection and baseline.** Use a scoped read-only Vercel
   identity, Neon metadata credential, and authorized GitHub read access.
   Run the provider-inputs command below. Inspect effective env metadata and
   integration settings in the owner dashboard where independently returned
   API evidence does not include the deployment-action mapping. Require a
   dedicated default Preview database record, zero overrides, payment and
   outbound denials, and an owner-approved baseline digest and config signer.
   Provider presence and authentication evidence are distinct from runtime
   proof. Enter the new settings only under the appropriate separately
   scoped approvals, with owner readback after each operation.
6. **Cost and first deployment.** Reuse the existing Vercel team, Neon project
   and budgets. No additional seat or paid add-on proposed. Keep current Neon
   idle suspension and one fixed stage branch. Three 10-minute Standard
   builds cost about US$0.42 before credits at US$0.014/min; Neon consumes
   actual CU-hours, storage, history and egress. Confirm current quota,
   measured usage and notice delivery before adding spend. Obtain a fresh
   single-attempt deployment approval only after the pre-submit evidence
   passes. No deployment or branch creation is part of provisioning.

## Exact commands and bootstrap

From an authorized source checkout and with the read identities installed by
the owner, using the path of the committed verifier on the Developer SSD:

```sh
node "$DG_GATE" --provider-inputs "$DG_NEW_STAGING_PROJECT_ID"
node "$DG_GATE" --ci-only "$DG_PR" "$DG_EXACT_SHA"
node "$DG_GATE" "$DG_APPROVED_BASELINE_FILE" "$DG_INTENT_FILE" "$DG_NEW_EVIDENCE_FILE"
```

`DG_GATE` is the absolute path to `scripts/staging-release-gate.mjs`.
The second and third commands require clean exact-HEAD checkout and the
unchanged preflight. Supply `DG_STAGING_APPROVED_BASELINE_SHA256` and
`DG_STAGING_NEON_READ_TOKEN` privately to the third command. For post-deploy
verification add the provider `deploymentId` and a `syntheticInvoices`
object with `owned`, `foreign`, and `number` to the intent. Supply
`DG_STAGING_HEALTH_OIDC_TOKEN`, `DG_STAGING_ATTESTATION_TOKEN`, and
`DG_STAGING_SYNTHETIC_CLERK_SESSION` privately to the verifier. The DOM/browser
workflow remains a separate acceptance step.

An owner-owned bootstrap manifest sets `bootstrap: true` with no rollback
deployment or rollback SHA. The approved failed-deployment response is
quarantine: do not assign an alias, accept traffic, retry or point to Production.
Preserve the failed deployment evidence; deletion is separately authorized.
Once the first Preview passes, record its deployment ID, URL, exact source SHA,
baseline digest, runtime and CI evidence. Initial recovery is isolation of the
failed Preview. Subsequent releases pin an accepted same-project Preview as
rollback. Issue a fresh signed baseline digest once when switching out of
bootstrap; ordinary release runs reuse the resulting approved configuration.

Current verifier requires Vercel-managed source provenance plus a matching
runtime system SHA. A SHA entered as ad hoc metadata cannot satisfy this
gate. If a disconnected manual upload supplies no trusted source SHA, stop
before acceptance. Qualify a separately authorized exact-source upload method
whose immutable upload receipt and provider deployment identity can be
independently reconciled. Do not connect Git or weaken the gate to make the
current method pass.

PR #1054 remains the accepted functional baseline. It predates the staging
attestation route. Preserve its exact head and carry the PDF patch into a
separately reviewed and recertified infrastructure-enabled staging candidate
before automated hosted acceptance. The separate manual-send candidate and
P2 remain out of scope. No change to INV-2026-0001 or historical resources.
