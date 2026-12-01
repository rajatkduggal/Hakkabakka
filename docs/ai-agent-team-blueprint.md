# HakkaBakka AI Agent Team — Blueprint

Status: design-only staging artifact. This branch is not the Cloudflare Pages production branch.

## Purpose

Extend the existing HakkaBakka website, ordering, POS, and Cloudflare backend with a supervised AI operations team. Keep the current Cloudflare stack and existing customer/order flows. Do not replace production with Blink.new or move data to Firebase.

## Source ideas applied

1. DPDP/data-protection reference: purpose limitation, clear notice, consent records, withdrawal, retention/deletion, access control, vendor disclosure, incident handling, and privacy-by-design.
2. Blink.new reference: role-based AI assistants that work as a coordinated team and produce operational reports.
3. Harvey/customer-acquisition reference: a dedicated growth function that converts local reach and campaigns into measurable visits, enquiries, and paid orders. The screenshot establishes the customer-acquisition problem, not Harvey's technical capabilities; no Harvey integration is assumed.

## Proposed agent roles

### 1. Growth & Customer Acquisition Agent
- Plan campaigns for Jalandhar and nearby service areas.
- Draft Instagram/Facebook posts, reels scripts, offers, and local promotion ideas.
- Attribute campaign links/codes to website visits, enquiries, and completed orders.
- Recommend spend and campaign changes; never publish, message customers, or spend money without approval.

### 2. Marketing Content Agent
- Create brand-consistent content for HakkaBakka Punjabi Dhaba, Sweets & Snax, and Dailyneeds.
- Reuse approved menu/pricing/assets only.
- Queue drafts for human review; no automatic public posting in phase 1.

### 3. Order & Customer Support Agent
- Read order status and approved menu/availability data through scoped API tools.
- Draft answers for customer questions and order issues.
- Never alter an order, refund, cancel, or promise delivery compensation without an authorized human action.
- Never expose one customer's order or phone number to another customer.

### 4. Business Analyst Agent
- Produce daily sales, item mix, channel, cancellation, discount, and payment reconciliation reports from POS/order records.
- Use aggregate data by default; do not send personal customer data to the model.
- Flag anomalies for review rather than editing financial records.

### 5. Security & Privacy Agent
- Monitor deployment/configuration changes, authentication failures, API errors, and unusual access patterns.
- Produce a weekly security checklist and incident alerts.
- Do not read or reveal secrets; do not change Cloudflare security settings automatically.
- Escalate suspected data exposure immediately.

### 6. Research Agent
- Research local competitors, menu positioning, public customer feedback, and market trends.
- Use public sources only unless a connected data source is explicitly authorized.
- Separate sourced facts from estimates and recommendations.

## Cloudflare-first architecture

- Keep existing Pages site and current production branch unchanged.
- Add a dedicated authenticated AI orchestration Worker only after code review.
- Use existing D1 databases only for the minimum required records; do not duplicate full customer/order datasets.
- Use Queues or Workflows for background jobs, retries, and scheduled reports where appropriate.
- Store model/provider credentials only as Worker secrets. Never put secrets in frontend code, Git, prompts, or logs.
- Use role-scoped tool functions: read-only by default; separate approval-gated write tools.
- Keep an audit log of agent, user, action, timestamp, approval, and result without logging secrets or unnecessary personal data.
- Keep AI output clearly labelled as draft/recommendation until a human approves it.

## Privacy and safety controls

- Show a clear privacy notice describing each data purpose before collecting personal data.
- Record separate, purpose-specific consent for newsletter/WhatsApp promotions; do not treat order fulfilment as marketing consent.
- Provide a simple opt-out/withdrawal route and honour it across connected marketing tools.
- Define retention periods and a verified deletion/erasure workflow.
- Restrict access by role; redact phone numbers and other identifiers in analytics prompts.
- Review all third-party processors and integrations before enabling data sharing.
- Set no-store caching for private API responses and ensure service-worker caching excludes authenticated/private API responses.
- Rate-limit login, order lookup, and public endpoints; validate authorization on the server for every sensitive operation.
- Do not claim DPDP compliance solely because these controls are planned; verify applicable legal requirements and implementation before launch.

## Human approval gates

Approval is required before:
- publishing a social post or campaign;
- sending bulk WhatsApp/SMS/email;
- changing menu prices, discounts, or stock;
- creating/cancelling/refunding/modifying an order;
- changing a customer record or consent state;
- changing Cloudflare DNS, WAF, SSL, secrets, bindings, databases, or production deployments.

## Rollout sequence

1. Discovery and threat model: map existing Workers, D1 schemas, auth, service-worker caching, external providers, and production branch.
2. Read-only foundation: dashboards, summaries, security alerts, and draft generation using masked/aggregated data.
3. Growth pilot: campaign drafts and trackable links/codes; measure visits, enquiries, and paid orders.
4. Human-approved actions: publish/send/order-management actions behind explicit review and audit.
5. Limited automation: only low-risk recurring reports and monitoring, with alerting and rollback.
6. Production release: test on a non-production branch/environment, review permissions and privacy, then obtain explicit release approval.

## Success measures

- Marketing: campaign-attributed visits, enquiries, conversion to paid orders, repeat customers, and cost per acquired customer (where spend data exists).
- Operations: order response time, unresolved query count, order error rate.
- Business: daily sales reconciliation accuracy, gross-margin visibility where cost data exists.
- Security/privacy: authentication/rate-limit alerts, private-data cache incidents, consent/opt-out processing, deletion requests, and time to incident escalation.

## Important implementation boundary

This document is a design artifact only. It does not install an AI model, create a Worker, access customer records, send messages, alter D1, change Cloudflare settings, or deploy to production. Those require implementation review, required provider credentials, testing, and explicit production approval.
