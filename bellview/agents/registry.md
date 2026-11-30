# Bellview runtime agent registry

| Runtime agent | Version and entry point | Inputs and outputs | Permissions and evaluation |
| --- | --- | --- | --- |
| AI Sales Closer 1 | Draft 1, variant A | Fixed disclosure, approved control, shared runtime facts. Produces speech and call evidence. | Retell draft may end its call. Verify identity, consent to continue, refusal, accuracy and safe checkout offline. |
| AI Sales Closer 2 | Draft 1, variant B | Same flow with one discovery recap change. | Same rules as A. Compare fit and checkout outcomes using persistent eligible assignment. |
| AI Sales Closer 3 | Draft 1, variant C | Same flow with a change to the direct checkout ask. | Same rules as A. Compare verified conversions and guardrails. |
| Primary QA | QA training 1.0 pilot, `operations/qa.mjs` | Stored call transcript, approved rubric, script and agent version. Returns evidence-linked category findings. | Reads evidence and writes evaluations. Missing transcript yields a missing-evidence result. |
| Adversarial QA | Adversarial training 1.0, `operations/qa.mjs` | Same initial evidence in separate context. Compares its findings with primary findings after independent assessment. | Writes findings and reconciliation through the evaluation pipeline. The original methodology transcript is available as a private input. An owner-approved model provider and calibration remain pending. |
| Analytics | `operations/report.mjs` | Retell and Stripe snapshots, version mappings, registered attribution references, and explicit UTC reporting window. Returns deterministic preliminary metrics. | Reads normalized operational records. Invalid input aborts the report. The interpretation adapter accepts a separately authorized model and the confirmed analytics source. Approved threshold alerts and scheduling remain pending. |

Draft control and candidate changes live in [closer-drafts.json](closer-drafts.json). [Shared runtime knowledge](runtime-knowledge.md) restricts spoken claims. The compiler renders these drafts with supplied owner settings or consumes the versioned script under `voice/scripts/<id>.md` when present. It lints the fixed opening and emits the draft Retell requests. Add the created LLM ID only in the later approved configuration workflow. Each artifact is fingerprinted with its script, voice, retention and source files. The source text and drafts confer no launch approval.

Test disclosure interruptions, explicit stop, wrong party, receptionist, completed CE, WebCE, unclear audio, human escalation, mismatched checkout price, payment secrecy, decline, and already-reported payment. Owner-only test calls need the approved callback number, current Retell storage and consent settings, Retell voices, test numbers and resolved product requirements.
