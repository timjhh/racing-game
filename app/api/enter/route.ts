import { NextResponse } from "next/server";
import { currentUid, enter, loadPlayer, withdraw } from "@/lib/game";
import type { Build } from "@/lib/engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  const body = (await req.json().catch(() => ({}))) as { raceId?: number; build?: Build };
  try {
    await enter(p, Number(body.raceId), body.build as Build);
    return NextResponse.json({ ok: true, balance: p.balance });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  const raceId = Number(new URL(req.url).searchParams.get("raceId"));
  try {
    await withdraw(p, raceId);
    return NextResponse.json({ ok: true, balance: p.balance });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
