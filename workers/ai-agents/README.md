# HakkaBakka AI Agent Worker — staging scaffold

This worker is intentionally isolated from production. It exposes:
- GET /health
- GET /agents
- POST /v1/agent/run (Bearer token required)

Six role-based agents produce drafts only: growth, marketing, orders, analyst, security, research. No agent can publish content, send customer messages, modify orders, issue refunds, change prices, or change Cloudflare settings.

## Staging setup

1. Create a separate Cloudflare Worker named `hakkabakka-ai-agents-staging`.
2. Configure the Workers AI binding named `AI`.
3. Create a separate staging D1 database, apply `migrations/0001_ai_agent_audit.sql`, and bind it as `DB`.
4. Set a long random `AGENT_API_TOKEN` using the Cloudflare secret store. Never commit it.
5. Set a staging-only route or use the worker preview URL. Do not attach the production domain.
6. Test /health, /agents, missing/invalid bearer token, invalid payload, and one request per agent.
7. Review privacy notice, retention, processor terms, rate limits and model settings before any production proposal.

## Important

- This scaffold does not read the existing POS/order/customer databases.
- Do not send real customer personal data or payment data in agent prompts.
- D1 audit stores request metadata only, not task text or model output. Agent generation is limited to 10 requests per minute per hashed client IP.
- The configured model ID must be checked against the account's current Workers AI availability before deployment.
- Keep the per-IP D1 rate limit enabled and add Cloudflare edge rate limiting before exposing generation endpoints beyond an internal admin UI.
- Production deployment and customer-facing integration remain disabled until security review and explicit release approval.
