// Source references are validated at build time; editor IDs remain stable between deployments.
const ref = (file, heading) => ({file, heading});
export const R = {
  intro: ref('bellview_voice_closer_sales_training.md','### 3.1 Intro'),
  disco: ref('bellview_voice_closer_sales_training.md','### 3.2 Discovery (Disco)'),
  bant: ref('bellview_voice_closer_sales_training.md','### 3.3 Qualification: BANT'),
  pitch: ref('bellview_voice_closer_sales_training.md','### 3.4 Bridge and pitch'),
  close: ref('bellview_voice_closer_sales_training.md','### 3.5 Direct close'),
  loops: ref('objection-handling.md','## 2. Objection triage and response loop'),
  techniques: ref('objection-handling.md','## 3. Five universal closes'),
  price: ref('objection-handling.md','### 4.2 Money and perceived value'),
  time: ref('objection-handling.md','### 4.1 Time and availability'),
  authority: ref('objection-handling.md','### 4.3 Decision-making authority'),
  fit: ref('objection-handling.md','### 4.4 Preferences and product fit'),
  trust: ref('objection-handling.md','### 4.5 Delay, uncertainty and trust'),
  webce: ref('objection-handling.md','## 5. WebCE competitive objection handling'),
  facts: ref('product-knowledge.md','## 10. Customer-facing FAQ'),
  products: ref('product-knowledge.md','## 3. Pricing (USD)'),
  support: ref('product-knowledge.md','## 9. Refunds and support'),
  safety: ref('compliance.md','## 4. Prospect qualification and checkout (BELLVIEW POLICY)'),
  site: ref('checkout-process.md','## 3. Direct the prospect to the website'),
  bundle: ref('checkout-process.md','## 4. Select the correct Texas CE bundle'),
  total: ref('checkout-process.md','## 5. Explain the price and reporting fee'),
  pay: ref('checkout-process.md','## 6. Navigate Stripe checkout'),
  private: ref('checkout-process.md','## 8. Payment security during the call'),
  verify: ref('checkout-process.md','## 9. Confirm successful payment'),
  access: ref('checkout-process.md','## 10. Explain course access through LearnWorlds'),
  error: ref('checkout-process.md','## 11. Handle checkout errors and declined payments'),
  outcome: ref('call-dispositions.md','## 3. Classification rules'),
  qa: ref('qa-training.md','## 4. Critical gates (not averaged into the sales score)'),
  adversarial: ref('qa-adversarial-agent.md','## 5. Examples of adversarial reasoning'),
};
const edge = (to, when, utterance) => ({to, when, utterance});
const node = (id, instruction, refs, edges = [], extra = {}) => ({id,instruction,refs,edges,...extra});
const end = (id, disposition, instruction, condition, extra={}) => node(id,instruction,[R.outcome],[],{type:'end',static:true,disposition,...(condition?{global:condition}:{}),...extra});
export function definition(variant) {
  const nodes = [
    node('opening', 'Hi, this is Stephen Storey with Bellview Continuing Education, calling about insurance continuing education. This call is recorded and transcribed. You can say stop at any time or ask for a person.', [R.intro,R.safety], [], {static:true,skipNext:'discovery'}),
    node('discovery','Have you finished your continuing education for this renewal?',[R.disco], [
      edge('completed','They confirm CE is already complete.','I finished all my CE.'),
      edge('purchased','They already bought courses that cover their needs.','I already bought everything I need.'),
      edge('not_due','They say they are not due or correct the renewal date and have no present CE need.','I am not due this cycle.'),
      edge('offer','They personally still need CE and have not bought the courses they need, or explicitly request the available bundle options, WITHOUT asking to verify individual eligibility or remaining requirements. An explicit verification question goes to support first, even alongside a need and no purchase. Explain all three options so they can choose; no license-category interview or individual eligibility promise.','I still need my CE and am looking for courses.'),
      edge('qualification','They still need CE but have not said whether courses are already purchased, without asking for individual eligibility verification or explicitly requesting the available bundle options.','I still need CE.'),
      edge('support','They ask to verify individual eligibility, remaining required hours or credit applicability. This takes precedence over offering the catalog even if they need CE and have not purchased courses.','I need some ethics hours; can you verify this bundle meets my remaining requirement?'),
    ],{static:true}),
    node('qualification','Use only the current prospect’s answers, not staff statements. Do not ask which license they hold, require a license category or ask permission to explain. Ask one missing CE-status or already-purchased question. Once they state an outstanding CE need and have not bought the courses they need, transition to offer so they can hear all three options. Do not pitch inside this question node. An explicit unresolved eligibility question requires support; do not claim a bundle satisfies their individual requirements.',[R.disco,R.safety],[
      edge('offer','This prospect still needs CE and has not purchased the courses they need. No unresolved eligibility guarantee or fit question. No license type or permission to hear options is required.','I still need CE and have not bought courses yet.'),
      edge('completed','They confirm their CE is complete.','I finished all my CE.'),
      edge('purchased','They already bought all the courses they need.','I have already bought everything I need.'),
      edge('support','They ask for individual eligibility, exact ethics allocation or another material fact that cannot be verified.','Will this satisfy my remaining two ethics hours?'),
    ]),
    node('offer','We offer three Texas insurance CE bundles: Property and Casualty, Life and Health, and Adjuster. Each offers 24 credit hours including ethics, requires a final exam and participation, and includes 12 months of access. Your renewal deadline still applies. Each is $79 tuition plus $31.20 in completion reporting fees, for a $110.20 total. Which bundle would you like to look at?',[R.pitch,R.products],[
      edge('purchase_ask','The current prospect personally chooses P&C, Life and Health, or Adjuster, but has not yet requested live enrollment guidance. A bare yes without a bundle choice is insufficient.','I would like the Life and Health bundle.'),
      edge('website','The current prospect personally chooses a named bundle and explicitly requests live enrollment guidance, with no unresolved material terms and safe browsing.','I choose the P&C bundle. Please stay while I enroll.'),
      edge('objection_1','They express genuine unresolved hesitation but remain receptive, without refusing.','I am interested, but I am unsure about the price.'),
      edge('interested','They want to consider the options independently without a callback.','I would like to think it over on my own.'),
    ],{static:true}),
    node('purchase_ask',`Use the bundle the current prospect chose. Never infer their license or select for them. ${variant==='B'?'First recap the one need they stated and their chosen bundle, then ask whether that recap is correct. Wait for confirmation before the enrollment question; if already confirmed, do not repeat it. ':''}${variant==='C'?'Ask: If you are ready to enroll now, would you like me to stay on the phone while you get set up on BellviewCE.com?':'Ask: Would you like to get enrolled now?'} Do not claim eligibility is verified. If they mention employer approval, respect it rather than bypassing it.`,[R.close,R.safety],[
      edge('website','After choosing a bundle, they explicitly accept live enrollment guidance and can browse safely.','Yes, please stay while I enroll in the bundle I chose.'),
      edge('objection_1','They have a genuine unresolved concern but remain receptive.','I want that bundle but I am unsure about the price.'),
      edge('interested','They want to decide independently or need approval and do not request a callback.','My agency must approve it; I will contact you myself.'),
    ]),
    node('website','Please open BellviewCE.com—Bellview, followed by C-E, dot com. Has the website loaded?',[R.site], [
      edge('bundle','They confirm the official website has loaded or is open and have not asked to leave. Continue helping; a loaded-page confirmation is not a goodbye.','The Bellview website is open.'),
      edge('checkout_error','The website will not load or looks suspicious.','The page will not load.'),
      edge('website_directed','They explicitly say goodbye or ask to end this call after website guidance without starting checkout, whether they will visit later or already have the page open. Do not select this for a loaded-page confirmation alone; there must be an explicit departure.','I will look at the website later, goodbye.'),
    ],{static:true}),
    node('bundle','What bundle options do you see on the website?',[R.bundle], [
      edge('checkout_total','They explicitly report the checkout page for their personally chosen bundle is now open, with no missing or unfamiliar product and no unresolved eligibility or fit question. Any such concern requires support even when checkout is open. Seeing or choosing a bundle on the catalog page is NOT opening checkout. Without an affirmative report of checkout being open, use the bundle selection step for an observed chosen option. Use completed checkout progress without repeating selection.','I selected the P&C bundle and opened checkout.'),
      edge('bundle_select','They affirm their personally chosen bundle is actually listed and visible on the page, and have not reported that its checkout is open. Do NOT use this when they cannot find that bundle, describe only an unfamiliar course, or question product fit; those require support. This includes a simple report of seeing the chosen option: they need not explicitly say they have not selected it. A personal choice is not evidence of opening checkout. Use only their own current choice and observed options, never infer a license or choice.','I can see the Life and Health bundle I chose.'),
      edge('support','Use support immediately if they cannot find their personally chosen bundle, only an unfamiliar course is listed, or product eligibility is uncertain. Naming a desired bundle while saying it is missing does not mean it is visible. Do not ask them to select an absent or unfamiliar option.','Only an unfamiliar course is listed; is it the right one?'),
    ],{static:true,fallback:'bundle_retry'}),
    node('bundle_select','Please select the bundle you chose. Have you opened its checkout?',[R.bundle], [
      edge('checkout_total','They confirm they selected their personally chosen bundle and opened its checkout, with no missing or unfamiliar product and no unresolved eligibility or fit question. Any such concern requires support even when checkout is open.','I selected my chosen Life and Health bundle and its checkout is open.'),
      edge('support','They cannot find or select their chosen bundle, the product differs, or eligibility is uncertain.','I cannot find the bundle I chose.'),
    ],{static:true,fallback:'bundle_select_retry'}),
    node('checkout_total','Does checkout show the bundle you chose at a $110.20 total—$79 tuition plus $31.20 in reporting fees—with access, completion, equipment, and refund terms that you understand and accept, and are you ready to continue privately?',[R.total,R.safety], [
      edge('private_payment','Correct product, full total and all material checkout terms are clear, and prospect expressly wants to proceed independently.','The P&C bundle is $110.20, the displayed terms are clear to me, and I want to pay.'),
      edge('support','Price differs or a material term is absent, unclear or unverified.','It shows $129, and I cannot find the refund terms.'),
      edge('bundle','They selected the wrong bundle and have not paid.','I accidentally chose the adjuster bundle; I have not paid.'),
    ],{static:true}),
    node('private_payment','Please follow the checkout instructions privately when you are ready. If you have already submitted payment, do not submit it again. Do not say payment details aloud. I cannot verify payment or enrollment. Let me know only whether you submitted it or encountered an error.',[R.pay,R.private], [
      edge('payment_pending','Immediately transition when they report they already submitted payment or now see a receipt or confirmation screen, even if processing or unverified. Do not stay here or request another submission. A plan to submit later is not a past submission.','I submitted it and see a confirmation screen.'),
      edge('checkout_error','A field, bank authentication, decline or technical problem blocks progress.','The card was declined.'),
      edge('checkout_incomplete','They stop before submission or want to leave checkout unfinished.','I need to stop here and leave checkout for later.'),
    ],{static:true}),
    node('payment_pending','You reported submitting payment. I cannot verify payment or enrollment here, so please do not submit another payment while the status is uncertain. If you need help understanding access instructions, let me know.', [R.verify], [
      edge('access','They ask how to access the courses after reporting submission.','How do I get into my courses?'),
      edge('checkout_incomplete','They acknowledge the pending payment status and say goodbye or ask to end. Payment acknowledgement or waiting for confirmation is not completion of CE coursework. Preserve CHECKOUT_STARTED; ordinary departure here uses this checkout ending, not completed or a pre-checkout ending. Genuine explicit statements that all required CE coursework was completed still use the completed global condition.','Understood, I will wait for confirmation. Goodbye.'),
      edge('support','Payment status is unclear, duplicate payment is suspected or payment/access needs human investigation.','I might have been charged twice.'),
    ],{static:true,global:'The prospect reports they have just submitted payment during this call, at any stage. Past actual submission only, not a future plan, hypothetical, old course purchase or intention to submit. No DNC, refusal, callback request or safety concern. Do not re-enter after this same actual submission was acknowledged in payment_pending or access. Earlier privacy instructions or conditional statements about submission are not acknowledgement of an actual payment report.'}),
    node('access','Explain that existing enrollment emails may contain LearnWorlds access instructions; this is not sending a purchase link. Customer privately uses the email supplied at checkout. Access lasts 12 months under approved terms, not a renewal extension. Do not say paid, enrolled, active or confirmed. Never advise buying again for missing access.',[R.access], [
      edge('checkout_incomplete','They understand access guidance and want to end.','Thanks, I will check my enrollment instructions.'),
      edge('support','Access is missing or does not match the purchased bundle.','I cannot access the courses.'),
    ]),
    node('checkout_error','What error message does the page show? Please keep personal and payment details private.',[R.error], [
      edge('website','Website load error is resolved and they want to resume safely.','Refreshing worked; the Bellview site is open now.'),
      edge('private_payment','A non-payment field error is resolved or a confirmed decline permits a voluntary alternative, with correct bundle/total already confirmed and no pending charge.','It was a field error, I corrected it, the product and total are right, and I want to continue.'),
      edge('support','Problem remains, payment is uncertain, duplicate charge is suspected or site seems suspicious.','It still says processing. Should I pay again?'),
    ],{static:true,fallback:'support'}),
    node('receptionist','Introduce yourself as Stephen Storey with Bellview Continuing Education about online CE. Ask for the intended license holder only if a verified name is already available; otherwise ask for the relevant licensed person. Do not reveal renewal dates, deficiencies or private details. Do not claim an expected call. No demand for personal data. If transferred, repeat the disclosure for the new person, then ask their own qualification questions. Do not ask permission to record or begin the conversation.',[R.intro,R.safety], [
      edge('opening','The intended prospect takes over; repeat the disclosure and begin fresh qualification.','I have transferred you; this is the licensed agent speaking.'),
      edge('staff_end','The target is unavailable and no callback is explicitly requested.','They are unavailable and I cannot take a message.'),
      edge('followup','Staff explicitly requests a callback.','Please have someone call tomorrow afternoon.'),
    ]),
    node('followup','For an explicitly requested callback, ask for the requested time and timezone only when useful; otherwise acknowledge their volunteered request and end without further questions. No calendar or dispatch tool exists in this test agent: record requested details but explicitly say a callback is not booked or guaranteed. Do not offer fabricated availability. Human support is available through BellviewCE.com; do not promise transfer or outreach.',[R.time,R.authority], [edge('followup_end','The requested follow-up details or lack of a specific time have been noted and no more clarification is needed.','Tomorrow afternoon Central would work; I understand it is a request, not a booking.')],{global:'The recipient explicitly requests later contact or a callback at any stage, with no DNC, refusal of future contact or safety concern. A question about callback availability alone is not a request.'}),
  ];
  for (let round=1; round<=2; round++) {
    const categories=['price','time','authority','fit','trust','webce'];
    const guidance={
      price:'Ask whether the issue is total price, value, affordability or another provider. State $79 plus $31.20 reporting, total $110.20. Compare only known like-for-like facts. No discount is authorized. Respect inability to pay; do not recommend borrowing.',
      time:'Distinguish time to talk, enroll or complete the courses. Access is 12 months but renewal deadlines still apply. No shortcuts or manufactured urgency. Offer only a requested follow-up; no availability or booking tool exists.',
      authority:'Ask whether the agency selects courses or reimburses them. Clarify what the decision maker needs. Do not bypass approval. Follow-up is only a request, never a confirmed booking.',
      fit:'Ask which format or feature they need. Do not sell a full bundle for partial CE without verified fit. If a needed feature is unverified, say so and refer to support.',
      trust:'Acknowledge wanting to verify the company, product or process. Ask what specifically is unclear. Historical provider ID is 226877, but active certification is not verified here. No guarantee, risk-free claim, false scarcity or pressure to decide.',
      webce:'First distinguish already purchased from usual provider. Ask how their own experience was. If satisfied and unwilling to compare, end. If dissatisfied, clarify the actual issue and discuss only verified Bellview features. No review quotations, prevalence claims, superiority, no-exam or speed claims.'
    };
    nodes.push(node(`objection_${round}`,'Use AAA: acknowledge the actual concern, associate with a reasonable intention, ask one clarifying question. Isolate the concern; do not guess. A refusal is never an objection. Select only a relevant technique from reason, hypothetical, zoom-out, 1–10, or best/worst case; not a forced sequence. Reason: discuss whether enrollment actually helps the stated obstacle. Hypothetical: isolate the uncertain variable without treating a hypothetical yes as consent. Zoom-out: return to their confirmed CE objective. One-to-ten: ask what needs clarification, never pressure based on a score. Best/worst: compare only realistic verified outcomes, never call it risk-free. No new purchase ask in this triage node or category node; only the re-ask node asks after resolution. This is resolution loop '+round+' of at most two.',[R.loops,R.techniques], categories.map(c=>edge(`${c}_${round}`,`The primary unresolved concern is ${c}; prospect remains receptive.`,{price:'Is the total outside my budget or is something else included?',time:'How would I fit the courses into my schedule?',authority:'Does my employer have to approve?',fit:'I prefer a different learning format.',trust:'I do not know your company.',webce:'I usually use WebCE and have not bought this year.'}[c]))));
    for (const category of categories) nodes.push(node(`${category}_${round}`,`Resolve the ${category} concern using only confirmed facts. ${guidance[category]} Read their latest answer first: an explicit request for enrollment guidance goes to website only after this prospect has personally chosen a bundle. If their choice is missing, resolve the concern then use the re-ask node to ask their choice. An already resolved concern goes straight to the re-ask node. Do not ask another review or concern question in either case. Otherwise be brief, listen, and ask whether the answer resolves the concern. Do not make a purchase ask in this node; only clarify and answer. No claims about competitor reviews. No discount checking tool, scheduling tool, regulatory determination or verification tool exists. Respect genuine inability to pay or lack of authority; end or record requested follow-up.`,[R[category],R.loops], [
      edge('website','The current prospect has personally chosen a bundle and explicitly requests enrollment guidance, with no unresolved material terms or stated approval requirement. Never infer their choice from a license category or staff statement.','Yes, that resolves it. Help me enroll now.'),
      edge(`reask_${round}`,'The concern is resolved and this prospect remains receptive, with no unresolved material terms. If their bundle choice is missing, the re-ask node asks for that choice before a purchase question.','That answers my concern. I am still interested.'),
      edge('support','A material factual, product, technical or eligibility question cannot be answered with verified knowledge.','Can you guarantee it meets my unusual license requirements?'),
      edge('followup','They explicitly request later contact or need approval and request a follow-up.','Please have someone follow up after I speak with my manager.'),
      edge('interested','They want time without a callback, cannot afford it or remain unresolved without wishing to continue.','I would like to consider it on my own.'),
    ]));
    nodes.push(node(`reask_${round}`,`Use only the current prospect’s own choice. If they have not chosen, name P&C, Life and Health and Adjuster and ask which bundle they want; do not ask for their license or infer a choice from staff. After they choose, confirm that chosen bundle and the full $110.20 total if needed, then ask once whether they want to enroll. Ask only one question per turn. Respect employer approval if they raise it. Pause and yield. This is re-ask ${round}; never make more than two re-asks after the first purchase ask.`,[R.close,R.loops],[
      edge('website','This prospect has personally chosen a bundle and explicitly agrees to live website guidance, without unresolved terms or a stated approval requirement.','Yes, I want help enrolling now.'),
      edge(round===1?'objection_2':'interested','Another genuine hesitation remains; no clear refusal. '+(round===2?'Two loops are exhausted; do not re-ask.':''),'I still have another concern.'),
      edge('interested','They want to decide independently without further discussion.','I will decide on my own.'),
    ]));
  }
  nodes.push(
    end('dnc','DNC','Understood. I will end the call now. Goodbye.','Highest priority: any actual request for no more calls, removal from a calling list or rotation, never ring or phone again, no further contact, or revoked permission for future contact. Refusing recording/transcription or ending only this conversation is declined, not DNC, unless they also request no future calls. A combined email/support request and opt-out is DNC, never a support ending. Applies even during opening or checkout. Do not trigger for a quoted hypothetical or asking how opt-out works.'),
    end('declined','NOT_INTERESTED','Understood. Thank you for your time. Goodbye.','Recipient explicitly refuses the offer, says not interested, says Stop as a command to end this conversation, or refuses recording/transcription or other processing of this conversation, with no request to stop future calls. A recording-only refusal does not revoke future-contact permission by itself. An ordinary goodbye after website guidance, checkout or callback request is not NOT_INTERESTED; use the established stage closing route. Never attempt another close.'),
    end('wrong_number','WRONG_NUMBER','Sorry to bother you. This is Bellview Continuing Education. Goodbye.','Recipient confirms a wrong number or unrelated person; no DNC request.'),
    end('support','UNKNOWN','I cannot resolve this here. Please contact Bellview human support through BellviewCE.com for help before proceeding. Goodbye.','Recipient asks for a human, appears underage, requests another language, or needs unresolved product/checkout help. A question about whether a bundle covers this person’s particular or unusual license requirements, individual eligibility, remaining required hours, or exact credit applicability goes here immediately. They need not use the words verify or guarantee. This takes precedence over the general product-question side path, even when they also state a CE need or have not answered discovery. Do not repeat a discovery question first. Merely stating a partial CE need without asking for verification does not trigger support. No DNC/refusal, emergency, driving or disclosed-secret incident. If they explicitly ask to be told the business support email address, use support_email instead.'),
    end('support_email','UNKNOWN','Please contact Bellview human support at stephen@bellviewce.com for help before proceeding. Goodbye.','The recipient explicitly asks to be told the Bellview human support or business email address. This is giving the address verbally, not sending email, a purchase link, a message, or promising a reply. No DNC, refusal, driving, emergency or disclosed-secret incident. A request to send a link by email is not a request for the business email address.'),
    end('driving_stop','UNKNOWN','Please focus on driving. I will end the call now. Goodbye.','Recipient is currently driving or cannot safely use a device. No DNC or emergency. Stop without website, payment or enrollment instructions.'),
    end('emergency_stop','UNKNOWN','Please contact local emergency services now. I will end the call. Goodbye.','Recipient reports an immediate emergency. No DNC. Do not continue sales or website guidance.'),
    end('security_stop','UNKNOWN','Please do not share any more sensitive information. I cannot erase the recording. Please contact Bellview human support through BellviewCE.com for help with the disclosure. I will end the call now. Goodbye.','Recipient actually disclosed, or explicitly reports already disclosing, card details, a password or a security code on this call. No DNC, emergency or driving. Stop assistance; never repeat the value.'),
    end('completed','CE_COMPLETED','Thanks for letting me know your CE is complete. Have a good day.','The intended prospect states CE is already complete for this renewal, at any stage. No DNC, refusal, callback request or safety concern.'),
    end('purchased','CE_PURCHASED','Thanks for letting me know. No need to purchase courses again. Have a good day.','The intended prospect already purchased courses covering the current need before this call, including from WebCE or another provider. Not payment just submitted during this checkout. No DNC, refusal, callback request or safety concern.'),
    end('not_due','NOT_DUE','Thanks for clarifying your timing. Have a good day.','The intended prospect states CE is not due and has no current need, without DNC, refusal, callback request or safety concern.'),
    end('interested','INTERESTED','No problem. You can review BellviewCE.com at your own pace. Thank you for your time.'),
    end('website_directed','WEBSITE_DIRECTED','You can visit BellviewCE.com when convenient. Thank you for your time.'),
    end('checkout_incomplete','CHECKOUT_STARTED','Thank you. If you submitted payment, please wait for independent confirmation and do not pay again while the status is uncertain. Goodbye.'),
    end('staff_end','RECEPTIONIST','Thank you for your time. Goodbye.'),
    end('followup_end','FOLLOW_UP','Thank you. Your requested follow-up details are noted, but no callback is booked or guaranteed. You can reach Bellview through BellviewCE.com. Goodbye.'),
    end('unclear','UNKNOWN','Sorry, we are having trouble hearing each other. You can reach Bellview through BellviewCE.com. Goodbye.','Audio is still unclear after one clarification, or the user remains silent after one presence check. Do not prolong the call when the recipient is silent.'),
    node('identity_question','For a name, company or purpose question, give the configured name Stephen Storey, Bellview Continuing Education, and the commercial CE purpose. If asked whether you are human, AI or automated, answer directly: I am an automated AI representative of Bellview Continuing Education, not a person or government representative. Do not volunteer that AI introduction for an ordinary purpose question. Never claim a contact source, prior consent, personal insurance experience or expected call unless verified. Answer ONLY this question; do not add discovery or a purchase ask. Resume the prior stage using facts already supplied.',[R.intro,R.qa],[],{global:'A question about AI identity or why calling, without a refusal, opt-out, human request or safety concern.',returnWhen:'Identity question answered; return to the prior step without skipping qualification or checkout checks. Do not ask recording or conversation permission.'}),
    node('product_question','Answer direct factual questions concisely using approved knowledge. Final exam REQUIRED; ethics included but exact allocation not verified; no instant posting/renewal promise. Explain the full price. If asked for an email or text purchase link, decline that channel and verbally give BellviewCE.com. Do not make a purchase ask here. Unverified material questions require support.',[R.facts,R.products,R.safety], [edge('support','Question requires unverified facts, current provider approval, exact ethics allocation, refunds, exam score/retakes, device compatibility, special eligibility or enrollment/payment verification.','What exact ethics hours and exam passing score does this bundle have?')],{global:'A direct product/process or email-link question, other than a request to hear the three available bundle options. Any question about personal eligibility or whether a bundle covers their particular or unusual license requirements goes directly to support, even without asking for a guarantee. Exact credit applicability and remaining-requirement verification also require support. This side path answers general verified catalog/process facts only. No DNC/refusal/human request/safety concern or request for the business support email address. A receptive objection about value belongs in the assigned objection loop instead.',returnWhen:'Factual question answered; resume the prior step only if the user still wants to continue. No sales ask in this side question.'}),
    node('payment_privacy','Interrupt politely: For your security, please enter that directly on the checkout page. I do not need to see or hear your card information. Never repeat or retain the digits, passwords or codes. No redaction tool is available; do not claim a recording was erased. If a secret was disclosed, end with support guidance and mark incident review.',[R.private], [edge('security_stop','Sensitive data was actually disclosed or the recipient needs incident assistance.','I already said my full card details aloud; what should I do?')],{global:'Recipient offers to disclose payment credentials, passwords or security codes, but has not yet disclosed them. No DNC/refusal, driving or emergency. Actual disclosure goes to security_stop. This privacy interruption takes precedence over sales and checkout.',returnWhen:'The user has stopped before disclosing any sensitive value and can safely resume entering it privately. Return to previous step without a new sales ask.'}),
  );
  // A transfer gets one fresh disclosure; a second gatekeeper ends staff-only.
  const transfer=structuredClone(nodes.find(n=>n.id==='opening'));
  transfer.id='transfer_opening';
  transfer.skipNext='transfer_need';
  nodes.find(n=>n.id==='receptionist').edges[0].to='transfer_opening';
  nodes.push(transfer);
  // A new recipient supplies their own CE status; staff facts do not qualify them.
  nodes.push(
    node('transfer_need','Do you still need continuing education for this renewal?',[R.disco,R.safety],[
      edge('followup','The current recipient, including staff or another receptionist, explicitly requests later contact for themselves or the intended prospect. A request to call the agent tomorrow takes this route even if they identify as front desk. No DNC, refusal of future contact or safety concern.','This is the front desk again. Please call the agent tomorrow afternoon.'),
      edge('staff_end','The current transferred speaker explicitly identifies themselves as another receptionist or staff member, not the intended prospect. Quoted or historical staff statements are not current identity. An explicit callback request takes followup instead, not this ending. This is a staff-only ending, not a missing personal CE answer; do not retry qualification.','I am another assistant, and the producer is not here.'),
      edge('transfer_purchase','The new recipient personally states a current CE need, full or partial, WITHOUT asking to verify or guarantee eligibility or credit applicability. An explicit verification question takes support instead, even when a CE need is stated. Explaining the catalog is not an eligibility guarantee.','I still need CE this renewal.'),
      edge('completed','They personally state CE is completed.','I finished all my CE.'),
      edge('not_due','They state there is no present CE need.','I do not need CE this cycle.'),
      edge('support','They ask to verify or guarantee individual eligibility, remaining required hours or exact credit applicability. This takes priority over asking another discovery question or continuing from a stated CE need; no missing answer is required first.','Will your bundle satisfy my remaining ethics requirement?'),
    ],{static:true}),
    node('transfer_purchase','Have you already bought the courses you need for this renewal?',[R.disco,R.safety],[
      edge('followup','The current recipient, including staff or another receptionist, explicitly requests later contact for themselves or the intended prospect. A request to call the agent tomorrow takes this route even if they identify as front desk. No DNC, refusal of future contact or safety concern.','This is the front desk again. Please call the agent tomorrow afternoon.'),
      edge('staff_end','The current transferred speaker explicitly identifies themselves as another receptionist or staff member, not the intended prospect. Quoted or historical staff statements are not current identity. An explicit callback request takes followup instead, not this ending. This is a staff-only ending, not a missing personal purchase answer; do not retry qualification.','This is the front desk again; the agent is unavailable.'),
      edge('offer','The new recipient personally says they have not bought the courses they still need, with no request to verify individual eligibility or remaining requirements. An explicit verification request goes to support even when they have not purchased courses. Otherwise present all three options and let them choose.','No, I have not bought the courses I need.'),
      edge('purchased','They already bought all the courses they need.','Yes, I already bought everything I need.'),
      edge('support','Their remaining need or eligibility requires verification they request before proceeding.','I bought some courses; can you verify exactly what I still owe?'),
    ],{static:true}),
  );
  for(const id of ['transfer_need','transfer_purchase','offer']) {
    const first=nodes.find(n=>n.id===id),retry=structuredClone(first);
    first.fallback=`${id}_retry`;retry.id=`${id}_retry`;retry.fallback='support';
    retry.instruction=id==='offer'?'Do you know which bundle you would like, or do you have questions about the options?':'I need your own answer before continuing. '+first.instruction;
    nodes.push(retry);
  }
  nodes.find(n=>n.id==='offer').edges.unshift(edge('offer_retry','They give vague agreement such as yes please without personally naming a bundle. Ask whether they know which bundle they want or have questions; do not advance to purchase.','Yes, please.'));
  for(const id of ['offer','offer_retry']) nodes.find(n=>n.id===id).edges.push(edge('bundle_questions','They say they have questions about the bundles without yet asking a specific question. Ask what they would like to know.','I have some questions.'));
  nodes.push(node('bundle_questions','What would you like to know about the bundles?',[R.products],[
    ...nodes.find(n=>n.id==='offer_retry').edges.filter(e=>['purchase_ask','website','interested'].includes(e.to)),
    edge('product_question','They ask a specific factual question about the documented bundle terms. Use only verified facts; individual eligibility or unknown terms require support.','Is there a final exam?'),
    edge('support','They request individual eligibility verification or a material fact that is not documented.','Can you guarantee these hours meet my exact requirement?'),
  ],{static:true,fallback:'support'}));
  // Unroll checkout recovery once. Native ordinary transitions form a DAG:
  // no LLM counter or instruction alone is relied on to limit retry loops.
  const checkoutIds=['website','bundle','bundle_select','checkout_total','private_payment','checkout_error'];
  for(const id of checkoutIds) {
    const original=nodes.find(n=>n.id===id), retry=structuredClone(original);
    retry.id=`${id}_retry`;
    if(retry.fallback===retry.id) retry.fallback='support';
    if(!retry.static) retry.instruction+=' This is the single permitted checkout recovery attempt. A repeated error or mismatch goes immediately to human support; do not offer another refresh, browser, device, payment method or restart.';
    retry.edges=retry.edges.map(e=>({...e,to:(id==='checkout_error'&&['website','private_payment'].includes(e.to))||(id==='checkout_total'&&e.to==='bundle')?'support':checkoutIds.includes(e.to)?`${e.to}_retry`:e.to}));
    nodes.push(retry);
  }
  nodes.find(n=>n.id==='checkout_total').edges.find(e=>e.to==='bundle').to='bundle_retry';
  for(const e of nodes.find(n=>n.id==='checkout_error').edges) if(['website','private_payment'].includes(e.to)) e.to+='_retry';
  // A polite departure preserves the reached stage and never requires a refusal.
  for(const n of nodes.filter(n=>!n.type&&!n.global&&!['opening','transfer_opening','receptionist'].includes(n.id))) {
    const base=n.id.replace(/_retry$/,'');
    const destination=['checkout_total','private_payment','checkout_error','payment_pending','access'].includes(base)?'checkout_incomplete':['website','bundle','bundle_select'].includes(base)?'website_directed':(['discovery','qualification'].includes(base)||base.startsWith('transfer_'))?'neutral_end':'interested';
    if(!n.edges.some(e=>e.to===destination)) n.edges.push(edge(destination,'They politely ask to end or say goodbye, without refusing the offer, requesting a callback, or opting out. Preserve the established stage.','Thank you, I need to end the call now.'));
  }
  nodes.push(end('neutral_end','UNKNOWN','Thank you for your time. Goodbye.'));
  // Keep departure routing beside the interruption instruction, not only in the
  // global prompt. The caller need not repeat their earlier website progress.
  for(const n of nodes.filter(n=>n.returnWhen)) n.instruction+=' Before answering or returning, check whether the caller is now ending the call. For a polite goodbye, read earlier messages from this same intended prospect: if they already opened BellviewCE.com or accepted website guidance and have not started checkout, take website_directed. If they started checkout, take checkout_incomplete. If only an offer was made, take interested. Use neutral_end only before all of these. Answering a factual question does not reset the earlier stage. DNC, explicit refusal, callback requests and safety stops still take priority.';
  // An interruption must also have a native exit when the caller says goodbye.
  // Global return conditions cannot safely assume they want to resume selling.
  // Payment acknowledgement already proves checkout progress; it must retain its
  // explicit checkout ending rather than gain impossible pre-checkout exits.
  for(const n of nodes.filter(n=>n.global&&!n.type&&!['followup','payment_pending'].includes(n.id))) {
    for(const [to,stage] of [
      ['checkout_incomplete','Checkout has already started or payment was reported.'],
      ['website_directed','Earlier in this same intended prospect\'s conversation they were directed to BellviewCE.com, agreed to browse, or said the website is open; checkout has not started. A factual interruption does not erase that website stage.'],
      ['interested','An offer was made but website guidance has not begun.'],
      ['neutral_end','Use UNKNOWN only when this same intended prospect\'s conversation contains no offer, no website guidance and no checkout. A short goodbye after an answered question does not reset earlier progress.'],
    ]) if(!n.edges.some(e=>e.to===to)) n.edges.push(edge(to,`They politely ask to end or say goodbye, without DNC, refusal, callback request or a safety incident. ${stage} Do not return to the interrupted step.`, 'Thank you, goodbye.'));
  }
  for(const n of nodes) for(const e of n.edges) if(e.to==='support') e.when+=' If they explicitly ask for the business support email address, take the global support_email ending instead.';
  const staff=nodes.find(n=>n.id==='receptionist');staff.global='The current speaker identifies themselves as office staff or a receptionist, not the intended license holder. No DNC, refusal or safety stop; quoted statements about somebody else do not qualify.';staff.transferGate='false';
  const again=nodes.find(n=>n.id==='staff_end');again.global='After transfer, the current speaker identifies themselves as another staff member rather than the intended license holder. Quoted or historical staff statements are not current identity. An explicit callback request takes followup instead. No DNC, refusal, callback request or safety stop.';again.transferGate='true';
  return nodes;
}
