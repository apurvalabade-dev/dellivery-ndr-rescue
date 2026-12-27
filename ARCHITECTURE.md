# Architecture

```mermaid
flowchart LR
  TMS[(Dellivery TMS sandbox)] -- poll / Ingest button / webhook --> ING[Ingest]
  ING --> ORCH[Orchestrator]
  CUST((Customer web chat)) <--> ORCH
  ORCH -- masked text, classify only --> LLM[Gemini]
  ORCH --> SM[State machine + templates]
  SM -- confirmed actions --> W[Write log + TMS client]
  W -- Idempotency-Key, read-back on unclear outcome --> TMS
  ORCH --> DB[(Postgres)]
  DB --> OPS[Ops console: list, takeover, metrics, timeline]
  OPS -- human reply --> CUST
```

## Request path
1. An NDR arrives (Ingest/poll, webhook, or the eval hook). `startConversation` reads it from the TMS, picks the opening message for its reason code and starts the conversation. It tries the primary TMS host and then the alternate, and remembers which host accepted the key.
2. Each customer message is handled under a per-conversation lock. STOP is checked first. Address conversations use a rule-based parser; everything else goes through `classify`, which returns an intent and a date from the LLM as validated JSON. If the LLM is unavailable, plain rules read the day, time of day and script.
3. `machine.ts` is a pure function `(state, intent, context) -> (next state, reply key, actions)`. Replies are fixed templates. Hindi, Tamil and Hinglish are hand-written; other languages are translated from the English template with a placeholder check.
4. Actions are executed by the write layer. The reply is returned only after the write finishes, so the eval hook sees a finished TMS write.

## Data model (Postgres)
- `conversations`: one per shipment conversation: awb, reason, language, `state`, `status` (active, resolved, escalated, closed, opted_out), `human_takeover`, `ndr` (JSON snapshot), `ctx` (slot or address in progress), `outcome`, reminder fields, `tms_base`, LLM token counters.
- `messages`: role (customer, agent, human) and text.
- `events`: the per-shipment timeline (ndr_received, msg_in, msg_out, write_ok, write_verified, escalated, reminder_sent, ...). No PII in event data.
- `writes`: the idempotency log: unique key `awb:ndr:action[:detail]`, status (pending, done, unknown, failed), attempts.

## Failure handling
- **TMS rate limit (30/min per key):** one schedule per key, 429 handled with `Retry-After`.
- **Random 500s:** reads retry with jittered backoff. Writes are never blindly resent: they carry an `Idempotency-Key`, and after a timeout or 5xx the shipment is read back to see whether the write landed.
- **Lost responses:** `lostresponse.ts` drops the response of a successful write; the TMS ends with exactly one reschedule.
- **LLM errors:** retry, fallback model, then rule-based fallback; repeated confusion becomes a human hand-off.
- **No reply:** one reminder, then the conversation is escalated to ops.

## Trade-offs
- **The model never decides a write.** It classifies; code decides; templates reply. Cost: less natural wording. Benefit: no invented promises, testable behaviour.
- **Confirm before every write**, including RTO. Slower than the client's "mark RTO and move on", but RTO is irreversible.
- **Polling over webhooks:** the transcript says the TMS drops webhook events; a receiver exists but is untested.
- **Opt-out per shipment:** sandbox NDRs share one phone number, so a phone-level block would silence unrelated tests. Production should add phone-level blocking.
- **Plain HTML console served by the same Express app:** one deployable service, no build step, less polish than a React app.
- **Rule-based address parsing, never the LLM:** keeps address text out of prompts. It is tuned to the sample formats and will miss unusual ones.
- **Tokens stored in the database in plain text** (sandbox keys). Production would use a secrets manager.