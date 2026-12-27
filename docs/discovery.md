# Discovery note: Dellivery NDR Rescue

## Problem
About 18% of cash-on-delivery shipments fail the first attempt. The NDR desk phones customers from a spreadsheet and reaches about 35% of them, often after the courier has marked the shipment for return. Each RTO costs the brand ₹150-200, and brands are leaving over RTO rates (pilot brands run 31%).

## Users
- **NDR desk (lead: Fatima):** needs to see every conversation and take over any of them.
- **Head of Last-Mile Ops (Ritu):** needs rescue counts and cost per rescued shipment.
- **Brands:** want fewer RTOs and no unauthorised promises.
- **Customers:** want to fix the problem in their own language (English, Hinglish, Hindi, Tamil).
- **TMS team (Karan):** needs a client that respects limits and never double-books a courier.

## Today
Failed attempt, then an NDR in the TMS, then an agent calls, then the outcome is keyed in by hand. Most calls come after the RTO decision.

## Success metrics (client targets, 4-week pilot)
| Metric | Baseline | Target |
|---|---|---|
| RTO rate, pilot brands | 31% | below 24% |
| Re-attempt success (delivered on the rescheduled attempt) | not measured | above 70% |
| Median time to resolve | calls after the RTO decision | under 2 hours |
| LLM cost per rescued shipment | n/a | at most ₹10 |
| NDR customers contacted within 30 minutes | about 35% reached at all | every one |

Guardrails: wrong or duplicate TMS writes = 0; STOP honoured every time; zero refund or discount promises.

## Measured so far (sandbox, 30 stratified sample conversations)
- Outcome accuracy 30/30 (100%) against the gold labels; 100-conversation run: 100/100.
- About 0.6 LLM calls and ~320 tokens per conversation; about ₹0.44 for 30 conversations, roughly ₹0.04 per rescued shipment (LLM only, at ₹23.21 / ₹139.29 per million input / output tokens).
- Lost-response test: the response to a successful write is dropped, and the TMS ends with exactly one re-attempt (5 of 5 runs).

## Scope (built)
Polling and manual ingest of the NDR feed; web chat agent for all five reasons (unreachable, future delivery, COD not ready, refused, address); replies in English, Hinglish, Hindi script and Tamil script (other languages machine-translated); write-back for re-attempt, address (pincode checked first), prepaid and RTO; per-shipment timeline; ops console with filters, takeover and metrics; PII masking; STOP; one reminder then hand-off; per-brand config.

## Not in scope
Outbound voice, real WhatsApp delivery (a web chat stands in), refunds or discounts (always declined; re-attempt or return offered), payment collection (the TMS issues the link), a tested webhook path (the transcript says webhooks drop events).

## Decisions and trade-offs
- The model only classifies a message; a state machine decides and templates reply, so the agent cannot invent a promise.
- Every write is confirmed by the customer first. "Don't want it" or "never ordered" gets one confirmation, then RTO, as the ops head asked ("if they insist, mark RTO, don't fight"). RTO is irreversible, so this is the riskiest choice.
- Each write carries an Idempotency-Key; after an unclear outcome the shipment is read back before any retry.
- Address text is parsed by rules and never sent to the LLM.

## Risks
- Hindi, Tamil and Hinglish templates are not yet reviewed by native speakers; other languages are machine-translated.
- LLM outages or rate limits: second model, then rules for slot scheduling, then a human hand-off.
- Name masking is regex-based and misses names in free text.
- A prepaid switch is counted as rescued when accepted, but the shipment stays `PREPAID_PENDING` until payment lands.
- The sample conversations are synthetic; the city on an address update is taken from the NDR, not asked.

## Week-1 rollout measurements
Reply rate and time to first reply; rescue rate by reason code and language; delivery success on rescued shipments against a manual-call baseline; prepaid payments completed; human takeover share; wrong-write count; opt-outs; LLM cost per rescued shipment.
