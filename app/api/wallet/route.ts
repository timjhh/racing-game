import { NextResponse } from "next/server";
import { currentUid } from "@/lib/game";
import { TEMPO_TESTNET, mppMode } from "@/lib/mpp";
import { nowSec } from "@/lib/schedule";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

// Helpers for the in-game test wallet: read its test-dollar balance, and fill it from Tempo's test-network
// faucet. Test network only: these dollars are free and worth nothing. With real money this becomes the
// Stripe onramp (Link), once Stripe approves the onramp for the account.
const isAddress = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(TEMPO_TESTNET.rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error || json.result === undefined) throw new Error(json.error?.message ?? `Tempo test network error ${res.status}`);
  return json.result;
}

async function balanceOf(address: string) {
  const data = `0x70a08231${address.slice(2).toLowerCase().padStart(64, "0")}`;
  const hex = await rpc<string>("eth_call", [{ to: TEMPO_TESTNET.pathUsd, data }, "latest"]);
  return Number(BigInt(hex)) / 1e6;
}

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAddress(address)) return NextResponse.json({ ok: false, error: "Bad address." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, balance: await balanceOf(address) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const m = mppMode();
  if (!m || m === "stripe-live") return NextResponse.json({ ok: false, error: "The test wallet is off." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { address?: string };
  if (!isAddress(body.address)) return NextResponse.json({ ok: false, error: "Bad address." }, { status: 400 });
  // One fill per player every 10 minutes is plenty for testing.
  const uid = await currentUid();
  if (!(await store().setOnce(`faucet:${uid}:${Math.floor(nowSec() / 600)}`)))
    return NextResponse.json({ ok: false, error: "You just got test dollars. Try again in a few minutes." }, { status: 429 });
  try {
    await rpc("tempo_fundAddress", [body.address]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: `The test-network faucet didn't answer: ${(e as Error).message}` }, { status: 502 });
  }
}
