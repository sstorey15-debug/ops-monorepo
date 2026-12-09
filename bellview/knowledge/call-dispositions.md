# Bellview CE | Call Dispositions

Version: 1.1 | Updated: December 3, 2026 | Request-versus-booking clarification; canonical codes unchanged

## 1. Purpose

Define standardized outcomes for outbound sales calls. All AI closers, the QA agent, the analytics agent, and the owner dashboard must use the same definitions.

## 2. Primary dispositions

Assign exactly one primary disposition to each completed call. Use the most specific supported outcome. Do not infer an outcome from silence, call duration, or an unverified assumption.

| Code | Disposition | Definition | Next action |
|---|---|---|---|
| NO_ANSWER | No Answer | Nobody answers and no voicemail is left. | Eligible for approved retry policy. |
| VOICEMAIL_LEFT | Voicemail Left | A permitted voicemail is successfully left. | Eligible for approved voicemail callback policy. |
| VOICEMAIL_NOT_LEFT | Voicemail Not Left | Voicemail is reached but no message is left. | Apply approved retry policy. |
| RECEPTIONIST | Receptionist / Staff | Staff or answering service answers, but the target agent is not reached and no more specific outcome applies. | End staff-only interaction; further contact requires approved policy. An explicit callback request uses FOLLOW_UP. |
| WRONG_NUMBER | Wrong Number | Number is confirmed not to belong to the target or associated agency. | Flag contact number for correction. |
| INVALID_NUMBER | Invalid / Disconnected | Carrier or dialer reports an invalid or disconnected number. | Suppress invalid number pending correction. |
| CE_COMPLETED | Agent Reached – Completed CE | Target agent confirms CE is complete. | Close current renewal-cycle outreach. |
| CE_PURCHASED | Agent Reached – CE Already Purchased | Target agent has already purchased courses but has not completed CE. | Close current outreach unless agent requests follow-up. |
| NOT_DUE | Agent Reached – Not Due Yet | Target agent states renewal is not currently due or disputes the listed renewal date. | Flag for renewal-date verification. |
| NOT_INTERESTED | Not Interested | Target agent declines the offer without requesting no further contact. | End current campaign outreach to this prospect. |
| INTERESTED | Interested | Target agent expresses interest but does not purchase or agree to a specific callback. | Follow approved contact policy. |
| WEBSITE_DIRECTED | Website Directed | Agent verbally directs prospect to BellviewCE.com, and prospect agrees to visit, but checkout is not started or confirmed. | Record website referral; no sale credit. |
| CHECKOUT_STARTED | Checkout Started | Prospect confirms beginning checkout during the call, but payment is not verified. | Reconcile with Stripe; follow up only as permitted. |
| FOLLOW_UP | Follow-Up Requested | Prospect or staff explicitly requests later contact or agrees to a specific callback request; no booking is implied. | Record requested details. Schedule only through an authorized scheduler within approved policy and verify the booking; otherwise state it is not booked or guaranteed. |
| SALE | Sale | A successful, non-test Stripe payment is verified and attributed to this call. | Close sales outreach and initiate normal enrollment workflow. |
| DNC | Do Not Call | Recipient requests no further calls or otherwise withdraws permission to call. | End the call immediately and record the DNC request; suppress relevant identifiers and cancel pending callbacks through authorized systems. Verify those actions separately; never claim unverified completion. No retry while suppressed. |
| HANG_UP | Hang-Up / Disconnected Call | Call ends before a meaningful outcome can be established. | Record whether target was reached; apply approved retry policy. |
| TECH_ERROR | Technical Error | Dialer, voice agent, connection, or integration failure prevents normal call completion. | Log error; investigate before retrying. |
| UNKNOWN | Unknown / Review Required | Available evidence is insufficient or conflicting. | Send to QA review; do not invent an outcome. |

## 3. Classification rules

1. DNC overrides every other disposition for outreach purposes. A verified purchase remains a separate transaction record even if a customer requests no more calls.
2. Record SALE only after payment verification. Verbal promises, website visits, checkout attempts, and payment screenshots alone are not verified sales.
3. When a callback is explicitly requested by the prospect or staff, use FOLLOW_UP unless DNC or a verified sale takes precedence. A question about availability alone is not a request. Preserve the underlying sales stage separately; this disposition does not mean a callback was booked.
4. A receptionist conversation is not a live target-agent conversation. An answering service is not voicemail.
5. An agent who already purchased CE is different from an agent who completed CE.
6. If a prospect hangs up after communicating a clear outcome, record that outcome rather than HANG_UP.
7. Never treat a call as permission to contact a prospect again if that permission is required but not established.
8. Do not send checkout links by email or SMS as part of this sales workflow. Guide interested prospects verbally to BellviewCE.com during the call.
9. The closer may not bypass suppression lists or change the authorized retry policy.
10. Use the compliance instructions when they impose stricter requirements than this file.

## 4. Required call record

| Field | Requirement |
|---|---|
| call_id | Unique dialer call identifier. |
| prospect_id | Stable target identifier from the prospect roster. |
| closer_id | AI closer identifier. |
| script_version | Assigned sales script or experiment variant. |
| campaign_id | Campaign identifier. |
| call_started_at | ISO 8601 timestamp with timezone. |
| duration_seconds | Actual dialer-reported duration. |
| attempt_number | Number of attempts to this prospect in the applicable campaign. |
| disposition | Exactly one code from Section 2. |
| target_agent_reached | true, false, or null if uncertain. |
| meaningful_sales_conversation | true, false, or null if uncertain. |
| sales_stage | not_reached, reached, qualified, interested, website_directed, checkout_started, or paid; null if unknown. |
| license_type | Adjuster, P&C, Life & Health, other, or unknown, only if already verified or volunteered. Do not ask license type or infer it from bundle choice. |
| renewal_date | Known renewal date; preserve source and verification status. |
| current_ce_status | completed, purchased, needs_ce, not_due, or unknown. |
| current_provider | Provider stated by prospect; null if unknown. |
| objections | Array of objection codes supported by conversation. |
| callback_at | Requested or agreed callback timestamp with timezone when known; otherwise null. Not evidence of a booking. Preserve any verified booking/cancellation reference separately. |
| do_not_call | Boolean; record the request and update suppression immediately if true. Missing system confirmation is unresolved, not permission to retry. |
| payment_reference | Verified Stripe payment identifier; otherwise null. |
| payment_status | none, pending, succeeded, failed, or refunded. |
| summary | Brief factual summary, without unnecessary personal information. |
| evidence_reference | Authorized transcript, recording, or system-event reference. |
| qa_status | pending, passed, failed, or review_required. |

## 5. Objection tags

Objections are secondary tags, not primary dispositions. Multiple tags may apply. Use CURRENT_PROVIDER_OTHER for an actual concern about staying with an existing provider; a provider mention alone is not an objection.

- PRICE
- CURRENT_PROVIDER_OTHER
- ALREADY_PURCHASED
- ALREADY_COMPLETED
- NO_TIME
- TRUST_OR_LEGITIMACY
- COURSE_FORMAT_OR_EXAM
- REPORTING_CONCERNS
- EMPLOYER_PROVIDES_CE
- NOT_DUE
- PAYMENT_OR_CHECKOUT_ISSUE
- OTHER

## 6. Callback management

These are operational requirements, not claims that a scheduler is installed. The current local closer has no callback booking or cancellation tool. It records a request and ends without promising an appointment or outreach; an authorized calling system must supply and verify scheduling/cancellation separately.

- Use the approved campaign retry limits, permitted calling hours, and suppression rules from the compliance and campaign configuration files.
- Prioritize explicitly requested callbacks.
- Store the requested callback time, timezone, prospect identifier and reason when supplied. Do not invent a time, availability or confirmed appointment. Record a verified booking or cancellation only when the responsible system provides evidence.
- Check suppression and payment status before every new attempt.
- Cancel sales callbacks after verified purchase or a do-not-call request.
- An opt-out ends the conversation immediately; record the request without asking the recipient to confirm it. A pending cancellation or suppression failure must block further calls until resolved; it is not a reason to retry.
- Do not automatically retry UNKNOWN or TECH_ERROR without appropriate review.
- Retry intervals and maximum attempts are owner-configured; this file does not authorize additional calls.

## 7. QA agent responsibilities

Compare the closer's disposition against authorized transcript, dialer, and payment evidence. Flag incorrect outcomes, unsupported sale claims, missed DNC requests, missed callback requests, and inaccurate target-agent classifications. Record original and corrected dispositions, correction reason, QA status, and timestamp. Preserve audit history. Prioritize DNC and payment discrepancies. If evidence is incomplete, mark review_required rather than guessing.

## 8. Analytics agent responsibilities

Calculate these metrics by closer, script version, campaign, and date range:

| Metric | Calculation |
|---|---|
| Total attempts | Count distinct outbound call IDs. |
| Live target-agent conversations | Calls with target_agent_reached = true. |
| Contact rate | Live target-agent conversations / total attempts. |
| Meaningful sales conversations | Calls with meaningful_sales_conversation = true. |
| Voicemail rate | VOICEMAIL_LEFT calls / total attempts. |
| Receptionist rate | RECEPTIONIST calls / total attempts. |
| Sales | Count distinct verified, attributed successful transactions. |
| Overall conversion | Sales / total attempts. |
| Live-agent conversion | Attributed sales / live target-agent conversations. |
| Checkout conversion | Distinct purchasing prospects among prospects with a recorded checkout start / distinct prospects with a recorded checkout start. |
| Gross revenue | Sum of verified attributed payment amounts before refunds and expenses. |
| Cost per acquisition | Attributable campaign cost / verified sales. |
| QA accuracy | Correct original dispositions / reviewed dispositions. |

Return null for zero denominators. Show counts alongside rates. Report refunds separately. Use payment event timestamps and call attribution consistently. Do not double-count transactions after retries. Keep event history so a later verified payment does not erase the original call outcome. For script tests, compare matched campaign conditions and report sample size; do not declare a winning script from insufficient evidence.

## 9. Owner dashboard

Display total calls, live target-agent conversations, contact rate, disposition breakdown, verified sales, live-agent conversion, overall conversion, gross revenue, acquisition cost, callback queue, DNC events, QA accuracy, and performance by closer and script variant. Include an exceptions queue for unknown outcomes, attribution failures, technical errors, and unresolved QA findings.

## 10. Integration and configuration

These codes are Bellview CE's canonical internal values, modeled on its previous CloudTalk disposition workflow. Map actual dialer tags and system events to these codes at integration time. Do not assume the names are native CloudTalk or Retell API values. The implementation must validate required fields and preserve call, payment, and QA event histories. Owner approval is required for retry limits, voicemail policy, attribution windows, and any changes to disposition definitions.
