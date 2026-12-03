// Buying carrots. Two ways in:
//  - a 50 cent pack (5,000 carrots) through Stripe Checkout, which offers Link and cards;
//  - 1 cent packs (100 carrots each) over MPP, paid in stablecoin on Tempo, for wallets and agents (lib/mpp.ts).
// Card and Link payments can't go below 50 cents at Stripe, so the 1 cent pack is stablecoin only.
//
// This branch only ever talks to a Stripe sandbox: it refuses any key that isn't a test key. Taking real
// money is a deliberate change to make later, after Stripe approves the account for it.
import { createHmac, timingSafeEqual } from "crypto";
import { PACKS } from "./data";

export type PaymentsConfig = {
  card: boolean; // Checkout (Link or card) is set up
  publishableKey: string | null; // when set, Checkout opens inside the game instead of on Stripe's page
  testMode: true;
};

/** The Stripe sandbox key, or null when none is set. Throws on a live key. */
export function stripeKey(): string | null {
  const k = process.env.STRIPE_SECRET_KEY;
  if (!k) return null;
  if (!/^(sk|rk)_test_/.test(k)) throw new Error("This build only takes Stripe sandbox keys (sk_test_ or rk_test_).");
  return k;
}

export function paymentsConfig(): PaymentsConfig {
  let key: string | null = null;
  try {
    key = stripeKey();
  } catch {
    key = null;
  }
  const pk = process.env.STRIPE_PUBLISHABLE_KEY ?? "";
  return {
    card: !!key,
    // The publishable key is meant for the browser. Only a sandbox one is accepted, to match the secret key.
    publishableKey: key && /^pk_test_[A-Za-z0-9]+$/.test(pk) ? pk : null,
    testMode: true,
  };
}

async function stripeApi<T>(method: "GET" | "POST", path: string, params?: Record<string, string>, version?: string): Promise<T> {
  const key = stripeKey();
  if (!key) throw new Error("Carrot packs aren't set up yet.");
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(version ? { "Stripe-Version": version } : {}) },
    body: method === "POST" ? body : undefined,
    cache: "no-store",
  });
  const json = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? `Stripe error ${res.status}`);
  return json;
}

type CheckoutSession = {
  id: string;
  url: string | null;
  client_secret?: string | null;
  livemode: boolean;
  payment_status: string;
  amount_total: number | null;
  currency: string | null;
  client_reference_id: string | null;
  metadata: Record<string, string>;
};

function packParams(uid: string): Record<string, string> {
  const pack = PACKS.card;
  return {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(pack.cents),
    "line_items[0][price_data][product_data][name]": `Paddock Rush: ${pack.label}`,
    "line_items[0][price_data][product_data][description]": "Carrots for race entries and cosmetics. Carrots can't be cashed out.",
    client_reference_id: uid,
    "metadata[uid]": uid,
    "metadata[pack]": "card",
    "metadata[carrots]": String(pack.carrots),
  };
}

/** Embedded Checkout for the 50 cent pack: Stripe's own payment form inside the game, so the buyer never leaves the page.
 *  Cards finish in place; a payment method that has to visit its bank comes back through return_url. */
export async function createEmbeddedCheckout(uid: string, origin: string): Promise<{ id: string; clientSecret: string }> {
  const s = await stripeApi<CheckoutSession>(
    "POST",
    "checkout/sessions",
    {
      ...packParams(uid),
      ui_mode: "embedded_page",
      redirect_on_completion: "if_required",
      return_url: `${origin}/api/buy/return?session_id={CHECKOUT_SESSION_ID}`,
    },
    "2026-11-18.endive",
  );
  if (!s.client_secret) throw new Error("Stripe didn't return a checkout form.");
  return { id: s.id, clientSecret: s.client_secret };
}

/** A Checkout page for the 50 cent pack (used when no publishable key is set). Link shows up there when it's on in the sandbox's payment methods. */
export async function createCardCheckout(uid: string, origin: string): Promise<string> {
  const s = await stripeApi<CheckoutSession>("POST", "checkout/sessions", {
    ...packParams(uid),
    success_url: `${origin}/api/buy/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?buy=cancelled`,
  });
  if (!s.url) throw new Error("Stripe didn't return a checkout page.");
  return s.url;
}

/** Checks a finished Checkout Session and says who to credit, or null if it isn't a paid carrot pack. */
export async function paidCardSession(sessionId: string): Promise<{ uid: string; carrots: number; key: string } | null> {
  if (!/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) return null;
  const s = await stripeApi<CheckoutSession>("GET", `checkout/sessions/${sessionId}`);
  return sessionCredit(s);
}

function sessionCredit(s: CheckoutSession) {
  const pack = PACKS.card;
  if (s.livemode) return null;
  if (s.payment_status !== "paid" || s.metadata?.pack !== "card") return null;
  if (s.amount_total !== pack.cents || s.currency !== "usd") return null;
  const uid = s.metadata.uid ?? s.client_reference_id;
  if (!uid || !/^[a-f0-9-]{36}$/.test(uid)) return null;
  return { uid, carrots: pack.carrots, key: s.id };
}

/** Verifies a Stripe webhook and returns a carrot credit for a completed carrot-pack Checkout, if it is one. */
export function webhookCredit(payload: string, sigHeader: string | null) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !sigHeader) throw new Error("Webhook isn't set up.");
  const parts = Object.fromEntries(sigHeader.split(",").map((kv) => kv.split("=") as [string, string]));
  const t = Number(parts.t);
  const v1 = sigHeader.split(",").filter((kv) => kv.startsWith("v1=")).map((kv) => kv.slice(3));
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - t) > 300) throw new Error("Bad signature.");
  const want = createHmac("sha256", secret).update(`${t}.${payload}`).digest();
  const ok = v1.some((sig) => {
    const got = Buffer.from(sig, "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  });
  if (!ok) throw new Error("Bad signature.");
  const event = JSON.parse(payload) as { type: string; livemode: boolean; data: { object: CheckoutSession } };
  if (event.livemode) return null;
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return null;
  return sessionCredit(event.data.object);
}
