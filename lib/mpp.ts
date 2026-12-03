// The 1 cent pack (100 carrots) over MPP: an HTTP 402 payment paid in stablecoin on Tempo, settled into
// the Stripe sandbox. Sandbox keys mean Tempo's test network and test dollars (pathUSD), so nothing real moves.
import Stripe from "stripe";
import { Mppx, Store, stripe } from "mppx/server";
import { PACKS } from "./data";
import { stripeKey } from "./payments";
import { sqlRows, tablePrefix } from "./store";

type Handler = ReturnType<typeof build>;
const g = globalThis as unknown as { __mpp?: Handler | null };

function build(key: string) {
  const store = process.env.DATABASE_URL
    ? Store.sql({ dialect: "postgres", query: sqlRows }, { table: `${tablePrefix()}_mpp` })
    : Store.memory();
  const methods = stripe.create({
    client: new Stripe(key),
    networkId: process.env.STRIPE_PROFILE_ID!,
    livemode: false,
    store,
    depositAddresses: { tempo: process.env.TEMPO_DEPOSIT_ADDRESS! },
  }).defaultMethods({ exclude: ["spt"] });
  return Mppx.create({ methods, secretKey: process.env.MPP_SECRET_KEY!, realm: "Paddock Rush" });
}

/** The MPP handler, or null when the 1 cent pack isn't set up. */
export function mpp(): Handler | null {
  if (g.__mpp === undefined) {
    const key = stripeKey();
    const ready = key && process.env.STRIPE_PROFILE_ID?.startsWith("profile_test_") && process.env.TEMPO_DEPOSIT_ADDRESS && process.env.MPP_SECRET_KEY;
    g.__mpp = ready ? build(key) : null;
  }
  return g.__mpp;
}

export const CRYPTO_PACK = { amount: (PACKS.crypto.cents / 100).toFixed(2), carrots: PACKS.crypto.carrots };
