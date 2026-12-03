// The 1 cent pack (100 carrots) over MPP: an HTTP 402 payment paid in stablecoin on Tempo, settled into
// the Stripe sandbox. Sandbox keys mean Tempo's test network and test dollars (pathUSD), so nothing real moves.
import Stripe from "stripe";
import { createHmac } from "crypto";
import { Mppx, Store, stripe } from "mppx/server";
import { PACKS } from "./data";
import { stripeKey } from "./payments";
import { sqlRows, tablePrefix } from "./store";

async function build(key: string) {
  const client = new Stripe(key);
  const store = process.env.DATABASE_URL
    ? Store.sql({ dialect: "postgres", query: sqlRows }, { table: `${tablePrefix()}_mpp` })
    : Store.memory();
  // Payments land at a Stripe deposit address. Use the one set in the environment, or find (or make) the
  // account's own Tempo address, so there's one less thing to set up by hand.
  const tempo = process.env.TEMPO_DEPOSIT_ADDRESS || (await stripe.findOrCreateDepositAddress(client, "tempo"));
  const methods = stripe.create({
    client,
    networkId: process.env.STRIPE_PROFILE_ID!,
    livemode: false,
    store,
    depositAddresses: { tempo },
  }).defaultMethods({ exclude: ["spt"] });
  // Signs the 402 challenges. Set MPP_SECRET_KEY to pin it; otherwise it's derived from the Stripe key.
  const secretKey = process.env.MPP_SECRET_KEY || createHmac("sha256", key).update("paddock-rush-mpp").digest("hex");
  return Mppx.create({ methods, secretKey, realm: "Paddock Rush" });
}

type Handler = Awaited<ReturnType<typeof build>>;
const g = globalThis as unknown as { __mpp?: Promise<Handler | null> };

/** The MPP handler, or null when the 1 cent pack isn't set up. */
export function mpp(): Promise<Handler | null> {
  if (!g.__mpp) {
    const key = stripeKey();
    const ready = key && process.env.STRIPE_PROFILE_ID?.startsWith("profile_test_");
    g.__mpp = ready
      ? build(key).catch((e) => {
          g.__mpp = undefined; // try again on the next request
          throw e;
        })
      : Promise.resolve(null);
  }
  return g.__mpp;
}

export const CRYPTO_PACK = { amount: (PACKS.crypto.cents / 100).toFixed(2), carrots: PACKS.crypto.carrots };
