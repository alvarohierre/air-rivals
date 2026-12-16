# Air Rivals · Stripe Checkout
The Worker exposes `/api/payments/config`, `/api/payments/checkout` and `/api/payments/webhook`.
Checkout requires a Supabase user session. Prices are EUR cents on the server. Signed webhooks
retrieve the Checkout Session from Stripe and credit the database atomically by session ID.
Test and live balances are separate. The fictional wallet remains separate.

## Cloudflare Worker settings
Set `STRIPE_MODE` to `test` or `live`, and `STRIPE_PAYMENTS_ENABLED` to `true` only when ready.
Set encrypted secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and
`SUPABASE_SERVICE_ROLE_KEY` (the legacy Supabase service_role JWT). Never commit these values.
The Stripe webhook endpoint is
`https://air-rivals-server.alvaro-hierre.workers.dev/api/payments/webhook`.
Subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
Use the signing secret for that exact endpoint and mode. Keep the webhook configured while
payments are in flight, even when new checkout is disabled.

Run `npm test`.
The database migration was already applied to the connected Minalva project. Apply it only
to other environments that do not already have it. Real currency spending and refunds require
additional server-side business rules before enabling those features.
