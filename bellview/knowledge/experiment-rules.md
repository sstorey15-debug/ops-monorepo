# Bellview CE | Sales Experiment Rules

Version: 1.0.0  
Status: Proposed policy; owner approval required before activation

## 1. Purpose and authority

Optimize verified sales, acquisition cost and contribution profit without sacrificing customer experience, factual accuracy or compliance. Apply `compliance.md` (or the repository's approved compliance policy), `product-knowledge.md`, `analytics-rules.md`, `call-dispositions.md`, `checkout-process.md`, the approved sales and objection-handling scripts, QA policy and original sales training transcript. Resolve actual file paths against the repository. Compliance and verified product facts override experimental instructions and transcript guidance. Do not invent missing transcript content.

## 2. Agent responsibilities

| Role | Responsibility |
|---|---|
| AI Closers 1, 2 and 3 | Execute assigned immutable script versions; record outcomes; do not self-edit scripts. |
| Analytics agent | Design allocation, calculate metrics from actual records, validate data, estimate uncertainty and recommend decisions. |
| Primary QA agent | Evaluate calls, identify recurring weaknesses, propose specific changes and supporting evidence. |
| Adversarial QA agent | Independently challenge QA findings and proposed changes against the original training transcript, approved policies and call evidence. |
| Owner | Approve experiment plans, candidate scripts, production promotion and rollback decisions; authorize spending limits. |

The orchestration system enforces permissions. QA agents may write proposals in a nonproduction workspace only. Neither QA agent nor analytics agent may modify production prompts, experiment thresholds or traffic assignments without approved authorization.

## 3. A/B/C experiment design

- A is the current approved production control; B and C are candidate versions.
- Define one primary hypothesis per experiment. Prefer one material change per candidate (opening, objection response, transition, close, etc.). For bundled changes, evaluate only the package effect.
- Record experiment ID, hypothesis, script hashes and versions, eligibility, assignment seed, allocation, dates, target sample, primary endpoint, minimum detectable effect, attribution window, analysis method, guardrails, budget and stopping rules before launch.
- Default allocation: 1:1:1. Cross all three scripts with all three closers; each closer should run each script in approximately equal proportions. Do not permanently assign one script to one closer, because voice or agent performance could confound results.
- Keep voice, model, tools, product price, checkout workflow, prospect sourcing, retry policy and other settings constant unless explicitly tested. Log unavoidable changes and assess their impact.
- Run concurrent variants across comparable days and approved local calling windows; never compare Monday-only A to Friday-only B.

## 4. Randomization and balanced assignment

Use the eligible Texas Department of Insurance prospect export and approved phone matching data. Deduplicate prospect records, normalize identifiers and apply consent, suppression, eligibility and contact-frequency rules before assignment.

Randomize using a persisted seeded allocation or randomized blocks. Stratify where feasible by license/bundle type, expiration proximity, agency versus direct contact, local time window, weekday and prior contact status. Avoid excessively small strata; combine sparse categories using predefined rules. If multiple prospects share an agency phone number, assign the shared agency/phone cluster to one variant to reduce contamination. Persist assignment before the first call; retries retain the same script. Never reassign based on outcomes or perceived likelihood of purchase.

Balance closer workload and calling hours within each variant. Report actual balance by stratum and closer. Investigate sample-ratio mismatch (default diagnostic p < 0.01), missing assignments, systematic differences in eligibility and crossover before declaring a result. Cluster-aware analyses must account for agency assignment and repeated contacts.

## 5. Instrumentation and attribution

For each attempt, retain experiment ID, prospect/cluster ID, closer ID, variant, exact script version/hash, relevant model and voice settings, local and UTC timestamps, attempt number, disposition, live-agent flag, duration, Retell call ID/cost, transcript or authorized reference, QA status and checkout outcome. For sales, retain Stripe transaction ID, verified payment status, amount, refunds, reporting fees and attribution evidence. Use approved access controls and retention rules; never collect payment card details in transcripts.

Count a live agent conversation only under the approved disposition definition; receptionists and voicemail do not qualify. Deduplicate unique live-contact prospects for the primary experimental endpoint. Report the existing operational conversion metric using all qualifying conversations separately so repeated conversations do not silently alter the experiment denominator.

Default attribution window: payment during the call or within 24 hours of a qualifying live conversation, with a reliable prospect-to-payment match. Report same-call conversions separately because live checkout is the operating objective. No emailed purchase links. Count only successful Stripe payments, deduplicate transactions and count at most one converted prospect for the primary endpoint. Additional genuine purchases may count toward revenue separately. Do not infer attribution from timing alone. Flag unmatched or ambiguous payments; reconcile refunds and disputes. Final analysis waits until the attribution window closes. Record late payments separately.

## 6. Metrics

| Metric | Calculation by assigned variant |
|---|---|
| Primary experimental conversion | Unique live-contact prospects with verified attributed purchase / unique live-contact prospects |
| Operational live conversion | Verified attributed sales / qualifying live agent conversations |
| Prospect-level ITT conversion | Unique assigned eligible prospects with verified attributed purchase / all assigned eligible prospects |
| Contact rate | Live agent conversations / total attempted calls |
| Overall call conversion | Verified attributed sales / total attempted calls |
| CAC | Attributable acquisition expense / verified attributed sales |
| Revenue per call | Attributed course revenue / total attempted calls |
| Net revenue | Course revenue less discounts, refunds and chargebacks, excluding pass-through taxes and reporting fees |
| Contribution profit | Net revenue less attributable variable expenses |
| Profit per assigned prospect | Contribution profit / assigned eligible prospects |
| Profit per call | Contribution profit / total attempted calls |
| QA score | Applicable QA score total / evaluated calls |

Include actual Retell, telephony, model, payment processing and other attributable variable costs; avoid double counting bundled fees. Allocate common acquisition costs using a predeclared method. Do not label contribution profit as company-wide net profit; report fully allocated operating profit separately if reliable overhead data exists. Show counts and denominators with all rates; zero denominator = N/A. Keep estimated costs visibly separate from actual costs.

Live-contact conversion is the primary sales effectiveness endpoint, but contact is a post-assignment event and may itself be affected by the script. Inspect prospect-level intention-to-treat (ITT) results, contact rates and economic guardrails to avoid selection bias. Keep all assigned eligible prospects in ITT regardless of answer, crossover or completion; log exclusions defined before randomization.

## 7. Sample size and statistical significance

Default: two-sided familywise alpha 0.05; power 80%; two planned comparisons (B vs A and C vs A). Use Holm adjustment for final comparisons and conservative Bonferroni alpha 0.025 per comparison for planning. If B vs C is also confirmatory, include it in the prespecified multiplicity family and recalculate sample size. Use confidence intervals and absolute percentage-point differences, not p-values alone.

Before launch, estimate baseline conversion from verified historical data or a separate calibration pilot and agree on a practically meaningful minimum detectable effect (MDE). Calculate required independent live-contact prospects per arm using a two-proportion power calculation, increasing for agency clustering, attrition and uneven allocation. Use simulation or suitable cluster-aware power methods when needed. The default screening floor is 100 unique live-contact prospects per arm, not a guarantee of significance or sufficient power. The formal target is the greater of this floor and the calculated requirement.

Illustrative independent-prospect planning targets (rounded upward to tens, two-sided alpha 0.025 per comparison, 80% power):

| Baseline | Target | Approximate live prospects per arm |
|---|---|---:|
| 5% | 10% | 530 |
| 10% | 15% | 840 |
| 10% | 20% | 250 |
| 20% | 30% | 360 |

These are planning examples, not Bellview CE's observed conversion rates. Use actual baseline and clustering to finalize. For equal allocation multiply the per-arm requirement by three. Forecast attempted calls using measured contact yield and unique-contact rate. Run for at least two full operating weeks by default, and until the planned sample and follow-up window are complete, subject to approved budget/time caps. If caps prevent adequate power, label the experiment inconclusive.

Do not repeatedly test significance and stop at the first favorable result. Interim monitoring is descriptive and for safety/data quality only unless an owner-approved sequential design specifies boundaries and alpha spending in advance. Analyze proportions with an appropriate prespecified method; use cluster-robust inference, randomization inference or cluster bootstrap as suitable for the assignment design. Use exact methods for sparse independent outcomes where appropriate. Report adjusted p-values, effect sizes, intervals, sample sizes, missing data and sensitivity analyses. Use cluster-aware uncertainty estimates for profit and CAC where feasible. Avoid post-hoc subgroup winner claims.

## 8. QA and adversarial review

Primary QA samples calls across all arms, closers, dispositions and time windows using comparable selection rules; include unsuccessful calls and all flagged serious incidents. Blind variant identity where practical. Use the same rubric version and calibrate evaluators against a common call sample. Keep targeted diagnostic reviews separate from representative QA score estimates.

Each proposed change must include exact script section, observed issue, supporting call IDs and timestamps, frequency and denominator, transcript citation (file/version and timestamp or line range), applicable policy, hypothesis, expected benefit, possible downside and measurable test outcome.

Adversarial QA independently evaluates whether the finding is supported by the original sales training transcript, whether the excerpt is in context, whether evidence is representative, whether causality is overstated, whether the candidate introduces inaccurate claims or pressure, and whether an alternative explanation or simpler change exists. It must distinguish transcript-supported principles from new hypotheses. If the transcript is unavailable, mark fidelity review blocked; do not fabricate quotations or certify fidelity.

Adversarial verdicts: SUPPORT, REVISE, REJECT, or ESCALATE. Record evidence and counterarguments. Primary QA responds with a revised proposal or documented rebuttal. Limit to two revision rounds by default; unresolved disagreements go to the owner. No majority vote overrides compliance or factual accuracy.

## 9. Recursive improvement cycle

1. Capture outcomes, costs and authorized call evidence.
2. Analytics validates data and identifies performance patterns.
3. Primary QA diagnoses weaknesses and drafts isolated candidate changes.
4. Adversarial QA challenges evidence, transcript fidelity and compliance.
5. Resolve disagreements and submit versioned candidates and an experiment plan to the owner.
6. After approval, run sandbox simulations for common objections, checkout errors, factual accuracy and compliance; require passing results before live exposure.
7. Launch the approved randomized experiment within its budget and guardrails.
8. Evaluate at the prespecified endpoint; report winners or inconclusive findings.
9. Owner approves promotion, further testing or retention of control.
10. Archive findings and repeat with the approved winner as the next control.

Recursive improvement means evidence-driven iteration, not autonomous rewriting of the training transcript, scoring rubric, production scripts or approval rules. Preserve unsuccessful experiments to avoid repeatedly testing failed ideas without new evidence.

## 10. Winner selection and decision rules

A candidate is eligible for promotion only when:

- Required sample, duration and attribution follow-up are satisfied and data integrity checks pass.
- Primary conversion improves over control with multiplicity-adjusted p < 0.05 and a point estimate meeting the preapproved practical improvement threshold. Report adjusted confidence intervals; uncertainty must be acceptable to the owner.
- Profit per assigned prospect does not deteriorate beyond the approved guardrail; CAC stays within the approved ceiling; ITT conversion and contact rate show no unacceptable degradation.
- Representative QA scores meet the approved minimum and no unresolved critical compliance, factual accuracy, payment security or customer safety issue exists.
- Results are not driven by one closer, a single agency or obvious allocation imbalance; review robustness without requiring significance in each subgroup.

Set numeric economic and QA guardrails before launch using approved business targets. If no thresholds are approved, do not launch. If both candidates qualify, choose provisionally by contribution profit per assigned prospect, then CAC, then QA, while reporting uncertainty. Do not claim B is statistically superior to C unless the direct comparison supports it under the prespecified analysis. If no candidate qualifies, retain A. If evidence is promising but insufficient, classify as inconclusive and propose a new approved experiment. A safety failure disqualifies a candidate regardless of sales results.

## 11. Owner approval and deployment

Submit an experiment packet with hypotheses, exact diffs, version hashes, QA and adversarial findings, allocation, power, budget, stopping rules and guardrails. Record explicit owner approval with timestamp, approved hashes and scope before any live testing. Testing approval is not production promotion approval.

After final analysis, submit the results packet and proposed production version. Require separate explicit promotion approval. Deploy only the exact approved artifact; use staged rollout if approved (suggested 10%, 25%, 100%) and monitor checkout success, compliance, contact and economics. Rollout monitoring is not a substitute for the controlled experiment. No silent prompt edits or automatic promotion.

## 12. Version history and rollback

Use immutable semantic versions and content hashes for scripts, QA rubric, training transcript reference, experiment configuration and runtime prompts. Store history in the existing repository and record commit IDs. Never overwrite historical versions. Suggested naming: `sales-script-v1.0.0`, `sales-script-v1.1.0`, `EXP-YYYYMMDD-001`.

Maintain a registry containing version, parent version, commit/hash, author, change summary, experiment ID, evidence, approval record, status, deployment timestamp and prior known-good version. Save allocation manifests and results with reproducible query or analysis references. Do not commit credentials, payment data or unnecessary personal information.

Immediately pause an affected variant for a credible critical compliance/security incident, systemic incorrect pricing or checkout failure, corrupted assignment or approved hard budget breach. Stop new calls for the affected variant and handle active calls safely. Alert owner; preserve evidence. Do not recycle affected prospects into another arm or silently discard their outcomes. Resume only after investigation and approval.

Owner may preauthorize automatic emergency restoration of the exact last known-good approved version; otherwise pause and await explicit rollback approval. Record trigger, affected versions, timestamp, decision maker, impact and verification results. Validate restored configuration and checkout before resuming. Analyze interrupted tests as such; restart under a new experiment ID if necessary.

## 13. Reporting and audit

Daily: assignment counts, calls, unique live contacts, verified sales, costs, CAC, contribution profit, QA alerts, budget usage and sample progress by arm and closer. Mark interim data provisional; do not announce winners early.

Final: design and deviations, assignment balance, sample and power assumptions, primary and ITT outcomes, adjusted statistical results, economic metrics, QA and adversarial findings, limitations, decision recommendation and approval status. Use actual data for calculations and AI reasoning for interpretation; never invent missing values.

Record all decisions, including rejected proposals, in the experiment registry. The owner dashboard should expose the current control version, active experiments, progress, economics, QA findings, pending approvals and rollback state.
