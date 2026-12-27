CREATE TABLE IF NOT EXISTS conversations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  awb           text NOT NULL,
  tms_key       text NOT NULL,            -- never log this
  tms_key_hash  text NOT NULL,
  phone_hash    text,
  reason        text,                     -- NDR failure reason
  language      text,
  state         text NOT NULL DEFAULT 'start',
  status        text NOT NULL DEFAULT 'active', -- active|resolved|opted_out|escalated|closed
  human_takeover boolean NOT NULL DEFAULT false,
  ndr           jsonb NOT NULL,           -- snapshot of the NDR event
  outcome       jsonb,
  reminder_due_at timestamptz,
  reminder_sent boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conv_awb_idx ON conversations (awb);
CREATE INDEX IF NOT EXISTS conv_reminder_idx ON conversations (reminder_due_at)
  WHERE reminder_sent = false AND status = 'active';

CREATE TABLE IF NOT EXISTS messages (
  id              bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id),
  role            text NOT NULL,          -- customer|agent|human|system
  text            text NOT NULL,          -- raw, shown in console only
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (       -- per-shipment timeline
  id              bigserial PRIMARY KEY,
  conversation_id uuid REFERENCES conversations(id),
  awb             text NOT NULL,
  type            text NOT NULL,          -- e.g. ndr_received, msg_in, write_ok
  data            jsonb NOT NULL DEFAULT '{}',
  at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_awb_idx ON events (awb, at);

CREATE TABLE IF NOT EXISTS writes (       -- the idempotency log
  idempotency_key text PRIMARY KEY,       -- awb:ndr_id:action
  conversation_id uuid REFERENCES conversations(id),
  action          text NOT NULL,
  payload         jsonb NOT NULL,
  status          text NOT NULL DEFAULT 'pending', -- pending|unknown|done|failed
  response        jsonb,
  attempts        int NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS opt_outs (
  phone_hash text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS ctx jsonb NOT NULL DEFAULT '{}';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS tms_base text;
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS llm_calls int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS llm_in int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS llm_out int NOT NULL DEFAULT 0;