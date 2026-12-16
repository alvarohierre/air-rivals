// Stripe Checkout and webhook endpoints for the Cloudflare Worker.
const ORIGIN = "https://airrivals.minalva.es";
const SUPABASE = "https://lpukgoezhewjopgxynrn.supabase.co";
const PUBLIC_KEY = "sb_publishable_Q3bAkBX1KsdUP8bP0vYIpg_UeWhAsDt";
const PACKS = Object.freeze({
  crystals_50: { crystals: 50, cents: 99 },
  crystals_200: { crystals: 200, cents: 299 },
  crystals_500: { crystals: 500, cents: 499 }
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function configured(env) {
  return ["test", "live"].includes(env.STRIPE_MODE) &&
    typeof env.STRIPE_SECRET_KEY === "string" &&
    ["sk_", "rk_"].some(prefix => env.STRIPE_SECRET_KEY.startsWith(prefix + env.STRIPE_MODE + "_")) &&
    typeof env.STRIPE_WEBHOOK_SECRET === "string" && env.STRIPE_WEBHOOK_SECRET.startsWith("whsec_") &&
    !!env.SUPABASE_SERVICE_ROLE_KEY;
}
function json(body, status = 200, cors = false) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json", "Cache-Control": "no-store",
    ...(cors ? { "Access-Control-Allow-Origin": ORIGIN, "Vary": "Origin" } : {})
  }});
}
async function stripe(env, path, options = {}) {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    ...options, headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
      ...(options.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) }
  });
  if (!response.ok) throw new Error("Stripe request failed");
  return await response.json();
}
async function userFromRequest(request) {
  const token = request.headers.get("Authorization");
  if (!token || !/^Bearer [^\s]+$/.test(token)) return null;
  const r = await fetch(SUPABASE + "/auth/v1/user", { headers: { apikey: PUBLIC_KEY, Authorization: token } });
  if (!r.ok) return null;
  const user = await r.json();
  return uuid.test(user.id || "") && !user.is_anonymous ? user.id : null;
}
export async function verifyStripeSignature(raw, signature, secret, now = Math.floor(Date.now()/1000)) {
  if (!signature || !secret) return false;
  const parts = signature.split(",").map(x => x.trim().split("="));
  const timestamps = parts.filter(([k]) => k === "t");
  if (timestamps.length !== 1 || !/^\d+$/.test(timestamps[0][1] || "")) return false;
  const timestamp = timestamps[0][1];
  if (!Number.isSafeInteger(Number(timestamp)) || Math.abs(now - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const payload = new TextEncoder().encode(timestamp + "." + raw);
  for (const [kind, hex] of parts) {
    if (kind !== "v1" || !/^[0-9a-f]{64}$/i.test(hex || "")) continue;
    const bytes = Uint8Array.from(hex.match(/../g), b => parseInt(b, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, payload)) return true;
  }
  return false;
}
export function validatedPayment(session, mode) {
  const meta = session?.metadata;
  const pack = meta && Object.hasOwn(PACKS, meta.sku) ? PACKS[meta.sku] : null;
  if (!pack || !/^cs_[A-Za-z0-9_]+$/.test(session.id || "") ||
      meta.app !== "air-rivals" || !uuid.test(meta.user_id || "") ||
      session.mode !== "payment" || session.payment_status !== "paid" ||
      session.currency !== "eur" || session.amount_total !== pack.cents ||
      session.livemode !== (mode === "live")) return null;
  return { p_session: session.id, p_user: meta.user_id, p_live: session.livemode,
    p_sku: meta.sku, p_amount: pack.cents };
}
async function checkout(request, env) {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "Inicia sesión" }, 401, true);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Solicitud inválida" }, 400, true); }
  const sku = body?.sku;
  if (typeof sku !== "string" || !Object.hasOwn(PACKS, sku)) return json({ error: "Paquete inválido" }, 400, true);
  const pack = PACKS[sku];
  const form = new URLSearchParams({
    mode: "payment",
    success_url: ORIGIN + "/?crystals=success",
    cancel_url: ORIGIN + "/?crystals=cancel",
    client_reference_id: user,
    "metadata[app]": "air-rivals", "metadata[user_id]": user, "metadata[sku]": sku,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(pack.cents),
    "line_items[0][price_data][product_data][name]": pack.crystals + " Air Crystals · Air Rivals"
  });
  const session = await stripe(env, "checkout/sessions", { method: "POST", body: form });
  if (typeof session.url !== "string" || !session.url.startsWith("https://checkout.stripe.com/")) throw new Error("Invalid checkout URL");
  return json({ url: session.url }, 200, true);
}
async function webhook(request, env) {
  const raw = await request.text();
  if (!await verifyStripeSignature(raw, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))
    return json({ error: "Invalid signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "Invalid event" }, 400); }
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type))
    return json({ received: true });
  if (event.livemode !== (env.STRIPE_MODE === "live")) return json({ error: "Mode mismatch" }, 400);
  const id = event.data?.object?.id;
  if (!/^cs_[A-Za-z0-9_]+$/.test(id || "")) return json({ error: "Invalid session" }, 400);
  const session = await stripe(env, "checkout/sessions/" + encodeURIComponent(id));
  // Delayed payment methods may complete before funds are available.
  if (session.payment_status !== "paid") return json({ received: true });
  const payment = validatedPayment(session, env.STRIPE_MODE);
  if (!payment) return json({ error: "Payment validation failed" }, 400);
  const result = await fetch(SUPABASE + "/rest/v1/rpc/credit_air_rivals_crystals", {
    method: "POST", headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payment)
  });
  if (!result.ok) throw new Error("Credit failed");
  return json({ received: true });
}
export async function paymentsRoute(request, env) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/payments/")) return null;
  if (path === "/api/payments/webhook" && request.method === "POST") {
    if (!configured(env)) return json({ error: "Payments disabled" }, 503);
    try { return await webhook(request, env); } catch { return json({ error: "Processing failed" }, 500); }
  }
  if (request.headers.get("Origin") !== ORIGIN) return json({ error: "Forbidden" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type", "Vary": "Origin" } });
  if (path === "/api/payments/config" && request.method === "GET")
    return json({ enabled: configured(env) && env.STRIPE_PAYMENTS_ENABLED === "true", mode: configured(env) ? env.STRIPE_MODE : null }, 200, true);
  if (path === "/api/payments/checkout" && request.method === "POST") {
    if (!configured(env) || env.STRIPE_PAYMENTS_ENABLED !== "true") return json({ error: "Compras desactivadas" }, 503, true);
    try { return await checkout(request, env); } catch { return json({ error: "No se pudo iniciar el pago" }, 502, true); }
  }
  return json({ error: "Not found" }, 404, true);
}
