# Production acceptance fixture register

Roadmap requirement `platform.release_engineering`. Status HOLD, pending owner certification. Staging remains the primary acceptance environment. Production fixtures are reserved for approved smoke tests and exceptional release verification.

## Register

| Field | Certification A | Certification B |
| --- | --- | --- |
| Proposed display name | DigitalGate Certification A | DigitalGate Certification B |
| Immutable application and Clerk organisation IDs | Pending verified inventory | Pending verified inventory |
| Dedicated test account ID and membership | Pending. Tenant-scoped Commerce manage only for approved setup, Commerce read for smoke testing | Pending. Tenant-scoped Commerce read, no A membership or operator authority |
| Synthetic provenance | Pending owner attestation and read-only verification | Pending owner attestation and read-only verification |
| Commerce invoice ID and number | Pending. One unissued synthetic draft | None required |
| Owner | DigitalGate owner | DigitalGate owner |

Use separate ordinary Clerk browser sessions with deployment protection on the candidate. Record account IDs, never passwords, cookies, tokens or bypass credentials. Record the environment, configuration evidence, owner approval references and last verification date with the populated register. November’s `cert-tenant-a` and restricted B were used in protected staging. The earlier Stripe test invoice is a billing fixture and supplies no Production Commerce invoice identity.

## Certification gates

1. The owner checks the Production organisation and Clerk registers for existing equivalents using immutable IDs, dedicated memberships and synthetic provenance. Reuse certified equivalents. Confirm no customer associations, ordinary customer memberships or platform-wide operator rights on test accounts.
2. Verify enforcement by immutable tenant ID. Deny Stripe Live checkout and payment actions, paid subscription creation, email and reminders and unrestricted automation. Exclude the tenants from commercial revenue and customer reporting. Record the controls and verify that absent or mismatched tenant identification fails closed. Display names and a zero invoice balance confer no protection.
3. Where existing controls cannot demonstrate those guarantees, separately review a minimal tenant-bound certification policy. Reuse application authorisation and tenant ownership checks. Gate outbound side effects and billing before provider calls, filter aggregate reports, and test the allow/deny matrix in staging. Any access exemption requires separate approval under the application access policy. The existing commercial exemption roster does not establish fixture authority.
4. Verify the effective Production draft route before use. The reviewed Commerce create path writes a draft and audit record without calling a provider or publishing an invoice event, and the overdue scan excludes drafts. Verify deployed automation and reporting independently. Draft creation and audit are separate writes, so reconcile by tenant and invoice ID after an ambiguous response before considering any further approval.

## Owner approval package

After the gates pass, use the established root-owned, time-limited Development Authority process for each required remote operation. Bind each approval reason to the exact host, route, immutable IDs where available, permitted count and expiry. Remote HTTP writes use `remote:mutate`; direct database writes are outside this package. Do not use a wildcard scope. Record operation receipts.

- Identity setup, only for verified inventory gaps. Approve the supported owner-managed organisation and membership workflow for at most two named synthetic tenants, with one dedicated account per tenant. Observe and record the resulting IDs and verify separation before proceeding. If that workflow requires self-signup, live billing, customer invitation or an unapproved entitlement change, stop.
- Invoice setup, after identity and side-effect controls pass. Approve one owner-attended Commerce draft save in the verified A tenant through the supported UI. Use a clearly labelled fictitious item, no linked customer or quote, no due date or payment details, and no issuance. Record the resulting draft ID, invoice number and audit reference. B is read-only and tests denial using the exact A fixture ID.
- Keep the draft for subsequent approved reads. No automatic reset. If an identity changes, a fixture is issued or linked, or isolation evidence drifts, suspend use and recertify. Replacement, archival or removal requires separate approval and a retention decision. Preserve INV-2026-0001 and all commercial records.

PR #1054 remains pinned to `7125718a199d1357b1a81da84ddb33cc38889587` with Next.js 16.4.5. Deployment, promotion and rollback retain their separate approvals. Record protected deployment identity and acceptance outcomes in the release evidence.
