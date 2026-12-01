# HakkaBakka AI Agent Worker — staging scaffold

This worker is intentionally isolated from production. It exposes:
- GET /health
- GET /agents
- POST /v1/agent/run (Bearer token required)

Six role-based agents produce drafts only: growth, marketing, orders, analyst, security, research. No agent can publish content, send customer messages, modify orders, issue refunds, change prices, or change Cloudflare settings.

## Staging deployment status

A separate Cloudflare Worker has been deployed:
- Worker: `hakkabakka-ai-agents-staging`
- URL: `https://hakkabakka-ai-agents-staging.mail-marvelgroup.workers.dev`
- Isolated D1 database: `hakkabakka-ai-agents-staging`
- Database ID: `1ed136db-30ea-4d57-84ce-e279cf67a99c`
- Workers AI binding: `AI`
- D1 binding: `DB`
- Database migration applied successfully.

The `AGENT_API_TOKEN` secret is configured in the staging Worker. The existing production Admin API now has a session-protected proxy at `GET /api/ai/agents` and `POST /api/ai/agent/run`, using a separate `AI_AGENT_TOKEN` Worker secret; the token is never exposed to the browser. Existing admin login and both production D1 bindings were retained. The production Admin API change is limited to these two new routes. No customer/order database data is passed to the AI service. The selected model was verified as available with a successful account-level Workers AI inference. The deployed Worker binding still requires an authenticated end-to-end request from the signed-in Admin dashboard to complete runtime validation.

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
