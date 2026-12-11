# Aggregate reporting core

Run from the repository root: `node --test app/server/governance/reporting.test.mjs`.

This standalone module is deliberately not an HTTP route. No financial data belongs in the public repository or browser. An operator can import the functions from a local script outside the checkout and supply verified aggregate exports in memory. All money fields are integer cents. Missing values are errors, not zeros.

- weekly: attempted and eligible calls, refund-adjusted sales, conversion, full operating contribution, regulatory counts and timely suppression.
- pilot: four consecutive Monday-start weeks; explicit minimum attempts, threshold in basis points, and regulatory metric. Only a preliminary gate, not authorization.
- reconcile: actual settled bank cash, separately from sales accrual and investment.
- capitalBalance: funded less returned principal.
- marginGate: conservative daily positive contribution on days with sales, with reconciled evidence; no-sale-day treatment requires agreement.

No account access, live data adapters, reporting delivery or external actions are implemented. Do not add raw records or private policy values to Git. Verify attribution, deduplication, refunds and bank settlement before supplying aggregates. Existing call safety gates remain unchanged. This change adds no dependencies. Decision: keep the calculation layer separate from the console until access control and private data sourcing are verified.

## Operator workflow
Keep the input and output outside the checkout, with owner-only file permissions. Run `node app/server/governance/report-cli.mjs < /private/report-input.json > /private/report-output.json`. Input is an object with `weeks`, `policy`, optional `bank`, `capital` and `days`; see the synthetic test fixture for required weekly fields. Null output sections mean missing evidence, never zero. No automatic external delivery. Review and attest before sharing.
