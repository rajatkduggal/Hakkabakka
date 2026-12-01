-- HakkaBakka AI agent audit metadata only.
-- Never store prompts, customer phone numbers, order details, tokens or model secrets here.
CREATE TABLE IF NOT EXISTS ai_agent_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL UNIQUE,
  agent_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft_generated', 'generation_failed')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_agent_audit_created_at ON ai_agent_audit(created_at);
