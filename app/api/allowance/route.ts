import { NextResponse } from "next/server";
import { ALLOWANCE, canClaimAllowance, currentUid, loadPlayer } from "@/lib/game";
import { nowSec } from "@/lib/schedule";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST() {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  if (!canClaimAllowance(p)) return NextResponse.json({ ok: false, error: "The stable allowance is for players short of an entry fee, once an hour." }, { status: 400 });
  p.balance += ALLOWANCE;
  p.lastAllowance = nowSec();
  await store().savePlayer(p);
  return NextResponse.json({ ok: true, balance: p.balance });
}
