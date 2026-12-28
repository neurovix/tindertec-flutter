// Stripe operations for TinderTec: creates the customer, the PaymentIntent for a premium
// plan and the subscription. Runs on the server so the Stripe secret key never ships
// inside the Flutter app; the app only holds the publishable key.
//
// Secrets: STRIPE_SECRET_KEY (Stripe dashboard > Developers > API keys).
// Deploy:  supabase functions deploy stripe-payments

import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Prices in centavos (MXN). The client sends a plan name, never an amount.
const PLANS: Record<string, number> = { Semanal: 2000, Mensual: 5000, Semestral: 10000 };

const STRIPE_API = "https://api.stripe.com/v1";

async function stripe(secret: string, path: string, params: Record<string, string>) {
  const response = await fetch(`${STRIPE_API}/${path}`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) return { ok: false as const, status: response.status, body };
  return { ok: true as const, body: body as Record<string, unknown> };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Método no permitido" });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return json(401, { error: "Sesión no válida" });

  const secret = Deno.env.get("STRIPE_SECRET_KEY");
  if (!secret) return json(500, { error: "Falta configurar la llave de Stripe" });

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? "");

  if (action === "payment_intent") {
    const amount = PLANS[String(body?.plan ?? "")];
    if (!amount) return json(400, { error: "Plan no válido" });
    const params: Record<string, string> = {
      amount: String(amount),
      currency: "mxn",
      "automatic_payment_methods[enabled]": "true",
      receipt_email: auth.user.email ?? "",
      "metadata[user_id]": auth.user.id,
      "metadata[plan]": String(body.plan),
    };
    if (typeof body?.customer === "string" && body.customer) params.customer = body.customer;
    const res = await stripe(secret, "payment_intents", params);
    if (!res.ok) return json(502, { error: "No se pudo crear el pago" });
    return json(200, { id: res.body.id, client_secret: res.body.client_secret });
  }

  if (action === "customer") {
    const email = auth.user.email;
    if (!email) return json(400, { error: "La cuenta no tiene correo" });
    const res = await stripe(secret, "customers", { email, "metadata[user_id]": auth.user.id });
    if (!res.ok) return json(502, { error: "No se pudo crear el cliente" });
    return json(200, { id: res.body.id });
  }

  if (action === "subscription") {
    const customerId = String(body?.customer ?? "");
    const priceId = String(body?.priceId ?? "");
    const paymentMethodId = String(body?.paymentMethodId ?? "");
    if (!customerId || !priceId || !paymentMethodId) return json(400, { error: "Faltan datos de la suscripción" });
    const res = await stripe(secret, "subscriptions", {
      customer: customerId,
      "items[0][price]": priceId,
      default_payment_method: paymentMethodId,
      "expand[0]": "latest_invoice.payment_intent",
    });
    if (!res.ok) return json(502, { error: "No se pudo crear la suscripción" });
    return json(200, res.body);
  }

  return json(400, { error: "Acción no válida" });
});
