# HakkaBakka Cloudflare Admin API

This is the source deployed as `hakkabakka-admin-api`.

## Required bindings

- `DB` → `hakkabakka-admin` (admin sessions, menu, offers, POS-originated orders)
- `ORDERS_DB` → `hb-orders` (online website orders and BHASH notification records)
- `ADMIN_PASSWORD` → Worker secret used for admin authentication

## Customer orders

`GET /api/orders` reads POS-originated orders from `DB` and online website orders from `ORDERS_DB`. It does not call Supabase or any external database. Online orders are returned read-only to preserve the source order/payment record.

## Deployment

Deploy `index.js` as the Worker main module with the bindings above. Keep `ADMIN_PASSWORD` as a secret; never commit secret values.
