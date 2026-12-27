# Dellivery NDR Rescue

**Live:** [https://YOUR-APP.onrender.com](https://dellivery-ndr-rescue-1-fx1b.onrender.com/) (tabs: *Ops console* and *Customer chat*)

An AI agent that contacts customers about failed cash-on-delivery shipments on a WhatsApp-style web chat, in their language, fixes the problem (new slot, corrected address, prepaid, or return) and writes the confirmed outcome back to the TMS.

## Test logins
- **Ops console token:** `YOUR-DEMO-TOKEN` (type it in the token box at the top of the Ops console). It protects sandbox data only and will be rotated after 31 Jan.
- **Customer chat:** no login. In the Ops console click **Ingest open NDRs** (5 is fine) to load sandbox shipments, copy an AWB from the list, paste it into the Customer chat tab and press Start.
- **Graders' hooks:** `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages`, exactly as specified (enabled by `EVAL_HOOKS=1`).

## Run locally
1. `cd server && npm install`
2. Copy `.env.example` to `server/.env` and fill it in (a TMS sandbox key from `POST /v1/sandbox/tenants`, a Postgres URL, a Gemini API key).
3. `npm run dev`, then open http://localhost:3000
4. Checks: `npm run typecheck`, `npm test`, `npx tsx src/scripts/smoke.ts` (22 end-to-end checks against the sandbox).

## Feature status
| Item | Status |
|---|---|
| M1 discovery note | Done (`docs/discovery.md`) |
| M2 TMS client: rate limit, retry/backoff, pagination, idempotent writes | Done; lost-response test passes (`src/scripts/lostresponse.ts`) |
| M3 agent for all 5 reasons, 4 languages, confirm-back, one reminder, polite close | Done; smoke-tested end to end |
| M4 write-back (reschedule, address, prepaid, RTO) and per-shipment timeline | Done |
| M5 ops console: list, filters, conversation view, takeover, metrics | Done |
| M6 PII masking, no promises, STOP | Done |
| G1 eval harness and cost per rescued shipment | Done (results below) |
| G2 per-brand config (tone, allowed actions, languages) | Done, unit-tested; not exercised in a live scenario |
| Bonus: pincode serviceability check | Done, live |
| Bonus: Hindi and Tamil script replies | Done, live |
| Webhook receiver (`/api/webhooks/ndr`) and auto-ingest | Written, **not tested against the live TMS**; polling/Ingest is the tested path |
| Outbound voice | Not built |

## Evaluation
`npx tsx src/scripts/evalrun.ts <sample_conversations.jsonl> --n 100` replays gold-labelled conversations through the same code the graders hit and compares the final TMS state with the gold outcome.
- 30 conversations (stratified over 9 outcome types): **30/30**.
- 100 conversations: **FILL IN** (accuracy and any failures).
- LLM cost on the 30-run: about ₹0.44, roughly **₹0.04 per rescued shipment** (LLM only; excludes hosting and messaging). Prices used: ₹23.21 / ₹139.29 per million input/output tokens.
- Not covered by the eval: landmark capture, reply language and wording.

## AI usage log
I used Claude (Anthropic) throughout as a pair programmer.
- **Claude drafted** most of the TypeScript (TMS client, write log, state machine, address parser, orchestrator, console page), the templates in Hinglish, Hindi and Tamil, the test scripts and the first drafts of these documents.
- **I did:** set up the environment, accounts and keys; ran and debugged everything locally; pasted real outputs back and fixed what broke; decided the priorities and scope; read the pilot pack; ran the smoke test, the lost-response test and the evals; and deployed it.
- **What caught real bugs:** running the pack's gold conversations (confirmation phrases and address formats were wrong at first), the smoke test (prepaid is `PREPAID_PENDING`, not `PREPAID`) and the LLM timeout that exposed the rule-based fallback.
- Hindi, Tamil and Hinglish text was written by the AI and has **not** been reviewed by native speakers.

## Known limits
- Other languages are machine-translated from fixed English templates, with a placeholder check; quality is not verified.
- STOP is enforced per shipment through the TMS opt-out flag, because sandbox customers share one phone number. Production should also block by phone.
- A clear "I don't want it" or "I never ordered this" ends in RTO after one confirmation. RTO is irreversible.
- A prepaid switch counts as rescued when the TMS accepts it, but the shipment stays `PREPAID_PENDING` until the customer pays.
- Name masking is regex-based; address text is never sent to the LLM. Customer name, phone and address are stored in the database.
- The city on an address update comes from the NDR record.
- The public chat page uses the sandbox key and is rate-limited per IP. The ops console is guarded only by a shared token.
- If the LLM is down, slot scheduling falls back to plain rules; other intents degrade to a human hand-off.
