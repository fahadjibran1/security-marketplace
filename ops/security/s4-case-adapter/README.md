# Restricted case queue candidate — not deployed

This stage adds a small fixed, disabled-by-default read endpoint to the existing admin
overview module. There is no migration or new DB grant. No personal record, free text,
documents, arbitrary lookup, SQL or write operation is available to the agent.
Case references are keyed pseudonyms (still treat as personal data); do not include them
in public issue trackers or persistent agent memory. Data is bounded to 50 active/pending
operational onboarding/review rows; demo, suspended, rejected and deletion records are
excluded. Counts may differ from aggregate totals because the queue intentionally omits
those categories and is capped. Absence is not closure. Human review status is not an
eligibility recommendation. Guard/company identity and evidence stay inside S4.

Server controls: independent 256-bit token digest, reference key and explicit enable flag;
no cache, read-only transaction with time limits, one bounded query, cooldown, sanitized
errors. The separate MFA Admin-only current-reference resolver returns internal portal ID
and type only to the authenticated human. Its UI/operator workflow still needs acceptance;
never expose the resolver as a tool or give the agent a human Admin credential.

Do not set S4_CASES_READ_ENABLED until the full release gate, actual provider recovery
readiness check, human resolver acceptance, agent tool scope and rollback have been
reviewed. Generate new credentials privately using existing encrypted local storage;
never reuse the aggregate token or put secrets in repo/logs/chat. The HMAC key must remain
separate and rotation breaks old references. Adapter register() can be incorporated in
the existing private admin runtime after the candidate is accepted. It refuses any call
without a dedicated token and S4_CASES_ADAPTER_ENABLED=true; do not install now.

Tests use synthetic data only. Run from the adapter directory: python -m unittest -v
test_cases.py. The existing release test includes the case policy, HTTP tests, CI-only
database projection fixture and CI-only synthetic backup/restore rehearsal. A synthetic
restore is not proof that a real managed-provider backup or external object store can be
restored. Do not clone the production dataset to a potentially routable test project.
No production write, merge, deployed release, permission change or paid restore is
part of this candidate. Rollback: keep both case enable flags false; if commissioned
later, disable the flags first and remove the tool; retain the existing aggregate and
mail connectors.
