# Release authority proposal

Proposed under `platform.release_engineering`. Adoption requires separate owner approval. Initial staging provisioning uses the current Development Authority Policy.

## Exact operation grants

After staging certification, the owner may sign a time-bounded standing grant for protected Preview only on the certified immutable Vercel team and project IDs. Pin the repository ID and approved baseline digest. For each run, bind a short-lived intent to the exact commit, trusted provider source mechanism, passing exact-head CI and immutable runner identity. Reject Production, aliases, arbitrary flags, mismatched links, caller-supplied source metadata, stale evidence and uncertified baselines. Revoke on project, integration, credential or protection drift. A trusted execution service owns credentials and constructs provider calls from validated fields.

## Single use and evidence

Operation approvals bind scope, project, source SHA or deployment ID, applicant, permitted executor, expiry and unique nonce. Atomically insert a unique consumption receipt in an owner-controlled durable store before the provider call. Parallel consumers lose the same atomic claim. Unknown or timed-out submissions still consume the claim. Reconcile by provider identity and audit record before an owner issues fresh authority. Record approval digest, executor, exact target, CI and baseline references, timestamps, provider request/deployment ID and outcome, with credentials excluded.

## Production and rollback

- R1 presentation releases may use bounded authority only after explicit policy adoption and protected acceptance with passing standard checks.
- R2 business changes require scoped owner release approval and functional evidence.
- R3 security and tenant-sensitive changes add independent review and negative-path acceptance.
- R4 financial, database and infrastructure changes require explicit operation approvals, verified recovery and separate authority for migrations or infrastructure writes.

Promotion binds the same accepted artifact. Conditional rollback authority pins the previous verified deployment and the candidate, with a defined failure trigger and short window. Check the candidate still serves before rollback and atomically claim the rollback authority. Record live verification independently of the mutation receipt.

## Adoption gate

Test wrong project, scope, SHA, expired grant, concurrent consumption, tampered evidence, ambiguous provider timeout, drift and rollback after a later release. Exercise the proposed executor in staging before approving standing authority. Changes to the live policy, executor credentials and audit store require separate approval.
