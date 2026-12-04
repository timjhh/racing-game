// Buying carrots. Two ways in:
//  - a 50 cent pack (5,000 carrots) through Stripe Checkout, which offers Link and cards;
//  - 1 cent packs (100 carrots each) over MPP, paid in stablecoin on Tempo, for wallets and agents (lib/mpp.ts).
// Card and Link payments can't go below 50 cents at Stripe, so the 1 cent pack is stablecoin only.
//
// PAYMENT_MODE picks the Stripe account side: "testmode" (the default, and anything that isn't "livemode")
// uses the sandbox, "livemode" takes real money. Each mode reads its own keys, so flipping PAYMENT_MODE is the
// whole switch:
//   test: STRIPE_TEST_SECRET_KEY, STRIPE_TEST_PUBLISHABLE_KEY, STRIPE_TEST_WEBHOOK_SECRET, STRIPE_TEST_PROFILE_ID
//   live: STRIPE_LIVE_SECRET_KEY, STRIPE_LIVE_PUBLISHABLE_KEY, STRIPE_LIVE_WEBHOOK_SECRET, STRIPE_LIVE_PROFILE_ID
// and either mode falls back to the plain STRIPE_* name. A key from the wrong side is refused, so a sandbox key
// never runs in live mode and a live key never runs in test mode.
import { isMainSite } from "./site";
import { createHmac, timingSafeEqual } from "crypto";
import { PACKS } from "./data";

export type PaymentsConfig = {
  card: boolean; // Checkout (Link or card) is set up
  publishableKey: string | null; // when set, Checkout opens inside the game instead of on Stripe's page
  testMode: boolean;
};

export type PaymentMode = "test" | "live";

/** "live" when PAYMENT_MODE is livemode (or live), "test" for any other value. Unset, the main site
 *  (paddockrush.com) is live and the test site uses the sandbox. */
export function paymentMode(): PaymentMode {
  const m = (process.env.PAYMENT_MODE ?? "").trim();
  if (!m) return isMainSite ? "live" : "test";
  return /^live(mode)?$/i.test(m) ? "live" : "test";
}
export const isLive = () => paymentMode() === "live";

/** A Stripe setting for the current mode: STRIPE_LIVE_<name> or STRIPE_TEST_<name>, else STRIPE_<name>. */
export function stripeEnv(name: string): string | undefined {
  const side = isLive() ? "LIVE" : "TEST";
  return process.env[`STRIPE_${side}_${name}`] || process.env[`STRIPE_${name}`] || undefined;
}

/** The Stripe secret key for the current mode, or null when none is set. Throws on a key from the other mode. */
export function stripeKey(): string | null {
  const k = stripeEnv("SECRET_KEY");
  if (!k) return null;
  if (isLive()) {
    if (!/^(sk|rk)_live_/.test(k)) throw new Error("PAYMENT_MODE is livemode, but the Stripe secret key isn't a live key (sk_live_ or rk_live_).");
  } else if (!/^(sk|rk)_test_/.test(k)) throw new Error("PAYMENT_MODE is testmode, but the Stripe secret key isn't a sandbox key (sk_test_ or rk_test_).");
  return k;
}

export function paymentsConfig(): PaymentsConfig {
  let key: string | null = null;
  try {
    key = stripeKey();
  } catch {
    key = null;
  }
  // Stripe provisioning hands the publishable key over as NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY.
  const pk = stripeEnv("PUBLISHABLE_KEY") ?? process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
  const live = isLive();
  return {
    card: !!key,
    // The publishable key is meant for the browser. It has to be from the same mode as the secret key.
    publishableKey: key && (live ? /^pk_live_[A-Za-z0-9]+$/ : /^pk_test_[A-Za-z0-9]+$/).test(pk) ? pk : null,
    testMode: !live,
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

/** Checkout Elements for the 50 cent pack: Stripe's Payment Element drawn inside the game, at the shop's full width,
 *  with the game's own Pay button. Cards finish in place; a payment method that has to visit its bank comes back
 *  through return_url. */
export async function createEmbeddedCheckout(uid: string, origin: string): Promise<{ id: string; clientSecret: string }> {
  const s = await stripeApi<CheckoutSession>(
    "POST",
    "checkout/sessions",
    {
      ...packParams(uid),
      ui_mode: "elements",
      return_url: `${origin}/api/buy/return?session_id={CHECKOUT_SESSION_ID}`,
    },
    "2026-11-18.endive",
  );
  if (!s.client_secret) throw new Error("Stripe didn't return a checkout form.");
  return { id: s.id, clientSecret: s.client_secret };
}

/** A Checkout page for the 50 cent pack (used when no publishable key is set). Link shows up there when it's on in the account's payment methods. */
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
  if (!(isLive() ? /^cs_live_[A-Za-z0-9]+$/ : /^cs_test_[A-Za-z0-9]+$/).test(sessionId)) return null;
  const s = await stripeApi<CheckoutSession>("GET", `checkout/sessions/${sessionId}`);
  return sessionCredit(s);
}

function sessionCredit(s: CheckoutSession) {
  const pack = PACKS.card;
  if (s.livemode !== isLive()) return null; // a session from the other mode never credits
  if (s.payment_status !== "paid" || s.metadata?.pack !== "card") return null;
  if (s.amount_total !== pack.cents || s.currency !== "usd") return null;
  const uid = s.metadata.uid ?? s.client_reference_id;
  if (!uid || !/^[a-f0-9-]{36}$/.test(uid)) return null;
  return { uid, carrots: pack.carrots, key: s.id };
}

/** Verifies a Stripe webhook and returns a carrot credit for a completed carrot-pack Checkout, if it is one. */
export function webhookCredit(payload: string, sigHeader: string | null) {
  const secret = stripeEnv("WEBHOOK_SECRET");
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
  if (event.livemode !== isLive()) return null;
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return null;
  return sessionCredit(event.data.object);
}
