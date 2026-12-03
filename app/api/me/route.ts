import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  const body = (await req.json().catch(() => ({}))) as { nickname?: string };
  const nick = String(body.nickname ?? "").trim();
  if (!/^[A-Za-z0-9 _.-]{2,20}$/.test(nick)) return NextResponse.json({ ok: false, error: "Use 2 to 20 letters, numbers, spaces, dots, dashes or underscores." }, { status: 400 });
  p.nickname = nick;
  await store().savePlayer(p);
  return NextResponse.json({ ok: true, nickname: nick });
}
