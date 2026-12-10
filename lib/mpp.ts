// Carrot packs over MPP: payments of 1 cent per 100 carrots, in stablecoin on Tempo. Two ways the same
// payment arrives: an HTTP 402 (a wallet in the browser, `npx mppx`) and an MCP tool call (an AI agent).
//
// PAYMENT_MODE (lib/payments.ts) picks the side:
//  - testmode, with a Stripe sandbox (sandbox secret key + a profile_test_ profile id): payments settle into
//    the sandbox through Stripe, on Tempo's test network.
//  - testmode without one: payments go to a Tempo test-network address (TESTNET_RECIPIENT) so the flow can be
//    tried end to end. Test-network dollars are free from a faucet and worth nothing. MPP_TESTNET=off turns
//    this off.
//  - livemode: real USDC on Tempo, settled into the live Stripe account. Needs a live secret key, a live
//    profile id (profile_, not profile_test_) and Stablecoins and Crypto approved on the account. Without all
//    of them, 1 cent packs are off; live mode never falls back to the test network.
import Stripe from "stripe";
import { createHash, createHmac, randomBytes } from "crypto";
import { Mppx, Store, Transport, stripe, tempo } from "mppx/server";
import { PACKS } from "./data";
import { isLive, stripeEnv, stripeKey } from "./payments";
import { LINK_PACKS_FOR_AGENTS, isMainSite } from "./site";

// The live Stripe profile that receives 1 cent payments on paddockrush.com (public: stripe.com/@sealabs).
const MAIN_LIVE_PROFILE = "profile_61VrjqLgLtvD9yiCMA6VrjqKRRSQRssaQ94AWz3WqCSu";
const profileId = () => stripeEnv("PROFILE_ID") || (isMainSite && isLive() ? MAIN_LIVE_PROFILE : "");

// Link packs for agents: 50 cents for 5,000 carrots, paid with a Shared Payment Token over MPP. An agent with a
// Link agent wallet (cards, bank or a Link balance) gets the token from Link, and the player approves it there.
// Using Shared Payment Tokens means agreeing to Stripe's agentic commerce seller terms, which is the account
// owner's call. Tim switched it on for the test site on Dec 10; paddockrush.com waits for his separate yes.
// Card payments can't go below 50 cents.
export const LINK_PACKS_ON = LINK_PACKS_FOR_AGENTS;
import { sqlRows, tablePrefix } from "./store";

/** A test-network address with no key kept anywhere: test dollars paid to it are simply gone. */
export const TESTNET_RECIPIENT = "0xAE5DBFd4415AdEa17a6385eA870ED11cb110bAC9" as const;
/** Tempo's test network and its test dollar, pathUSD (6 decimals). */
export const TEMPO_TESTNET = { chainId: 42431, rpc: "https://rpc.moderato.tempo.xyz", pathUsd: "0x20c0000000000000000000000000000000000000" } as const;

export type MppMode = "stripe-live" | "stripe-sandbox" | "testnet" | null;

function safeStripeKey() {
  try {
    return stripeKey();
  } catch {
    return null;
  }
}

/** Which way 1 cent packs are paid right now, or null when they're off. */
export function mppMode(): MppMode {
  const key = safeStripeKey();
  const profile = profileId();
  if (isLive()) return key && profile.startsWith("profile_") && !profile.startsWith("profile_test_") ? "stripe-live" : null;
  if (key && profile.startsWith("profile_test_")) return "stripe-sandbox";
  if (process.env.MPP_TESTNET !== "off") return "testnet";
  return null;
}

async function build(mode: Exclude<MppMode, null>) {
  const store = process.env.DATABASE_URL
    ? Store.sql({ dialect: "postgres", query: sqlRows }, { table: `${tablePrefix()}_mpp` })
    : Store.memory();
  let seed: string;
  let methods;
  if (mode === "stripe-sandbox" || mode === "stripe-live") {
    const live = mode === "stripe-live";
    const key = stripeKey()!;
    const client = new Stripe(key);
    // Payments land at the account's Tempo deposit address: the one in the environment for this mode, or found (or made).
    const address =
      (live ? process.env.TEMPO_LIVE_DEPOSIT_ADDRESS : process.env.TEMPO_TEST_DEPOSIT_ADDRESS || process.env.TEMPO_DEPOSIT_ADDRESS) ||
      (await stripe.findOrCreateDepositAddress(client, "tempo"));
    methods = stripe
      .create({ client, networkId: profileId(), livemode: live, store, depositAddresses: { tempo: address } })
      .defaultMethods({ exclude: LINK_PACKS_ON ? [] : ["spt"] });
    seed = key;
  } else {
    methods = tempo.charge({ testnet: true, recipient: TESTNET_RECIPIENT, currencies: [TEMPO_TESTNET.pathUsd], store });
    seed = process.env.DATABASE_URL ? createHash("sha256").update(`mpp:${process.env.DATABASE_URL}`).digest("hex") : randomBytes(32).toString("hex");
  }
  // Signs the payment challenges. MPP_SECRET_KEY pins it; otherwise it's derived from a private value.
  const secretKey = process.env.MPP_SECRET_KEY || createHmac("sha256", seed).update("paddock-rush-mpp").digest("hex");
  return {
    mode,
    http: Mppx.create({ methods, secretKey, realm: "Paddock Rush" }),
    mcp: Mppx.create({ methods, secretKey, realm: "Paddock Rush", transport: Transport.mcp() }),
  };
}

type Handlers = Awaited<ReturnType<typeof build>>;
const g = globalThis as unknown as { __mpp?: { mode: MppMode; p: Promise<Handlers | null> } };

/** The MPP handlers (HTTP and MCP), or null when 1 cent packs are off. */
export function mpp(): Promise<Handlers | null> {
  const mode = mppMode();
  if (!g.__mpp || g.__mpp.mode !== mode) {
    const p = mode
      ? build(mode).catch((e) => {
          g.__mpp = undefined; // try again on the next request
          throw e;
        })
      : Promise.resolve(null);
    g.__mpp = { mode, p };
  }
  return g.__mpp.p;
}

export const MAX_PACKS = 100;

/** Whether agents can pay for a Link pack right now (only with Stripe behind MPP, and only once switched on). */
export function linkPacksOn() {
  const mode = mppMode();
  return LINK_PACKS_ON && (mode === "stripe-live" || mode === "stripe-sandbox");
}

/** The 50 cent Link pack: one per payment. */
export function linkOrder() {
  const { cents, carrots } = PACKS.card;
  return { packs: 1, cents, amount: (cents / 100).toFixed(2), carrots };
}

type ChargeOpts = { amount: string; description: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ChargeFn = (o: ChargeOpts) => (input: any) => Promise<any>;

/** The charge handler for one way of paying: stablecoin (tempo) or a Link Shared Payment Token (stripe). */
export function chargeFor(m: unknown, pay: "crypto" | "link"): ChargeFn {
  const x = m as Record<string, { charge?: ChargeFn } | undefined>;
  const fn = pay === "link" ? x.stripe?.charge : x.tempo?.charge;
  if (!fn) throw new Error(pay === "link" ? "Link packs aren't set up on this server." : "1 cent packs aren't set up on this server.");
  return fn;
}

/** The price and carrots for `packs` 1 cent packs (1 to 100), or null for a bad count. */
export function cryptoOrder(packs: unknown) {
  const n = packs === undefined || packs === null || packs === "" ? 1 : Number(packs);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PACKS) return null;
  const cents = n * PACKS.crypto.cents;
  return { packs: n, cents, amount: (cents / 100).toFixed(2), carrots: n * PACKS.crypto.carrots };
}
