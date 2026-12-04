import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { store } from "@/lib/store";
import { schedule } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  if (!p.google) return NextResponse.json({ ok: false, error: "Sign in with Google to choose your own name." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { nickname?: string };
  const nick = String(body.nickname ?? "").trim();
  if (!/^[A-Za-z0-9 _.-]{2,20}$/.test(nick)) return NextResponse.json({ ok: false, error: "Use 2 to 20 letters, numbers, spaces, dots, dashes or underscores." }, { status: 400 });
  p.nickname = nick;
  const s = store();
  await s.savePlayer(p);
  // If they've already ponied up for the next race, show the new name on that entry too.
  const sch = await schedule();
  if (sch.lobby !== null && sch.entriesOpen) {
    const mine = (await s.getEntries(sch.lobby)).find((e) => e.uid === p.uid);
    if (mine && mine.owner !== nick) await s.putEntry(sch.lobby, { ...mine, owner: nick });
  }
  return NextResponse.json({ ok: true, nickname: nick });
}
