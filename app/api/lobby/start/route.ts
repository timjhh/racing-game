import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { HOST_START, getCard, hostOf, lobbySeen, markSeen, schedule, startNow } from "@/lib/schedule";
import { store } from "@/lib/store";
import { MAX_FIELD } from "@/lib/data";

export const dynamic = "force-dynamic";

/** The host starts the race now instead of waiting out the countdown. */
export async function POST(req: Request) {
  const uid = await currentUid();
  const body = (await req.json().catch(() => ({}))) as { raceId?: number };
  const raceId = Number(body.raceId);
  const sch = await schedule(true);
  if (sch.lobby !== raceId || !sch.entriesOpen) return NextResponse.json({ ok: false, error: "That race can't be started now." }, { status: 400 });
  const s = store();
  const entries = await s.getEntries(raceId);
  if (!entries.some((e) => e.uid === uid)) return NextResponse.json({ ok: false, error: "Enter a horse first." }, { status: 400 });
  // Pressing the button means you're here.
  const seen = await lobbySeen(raceId);
  await markSeen(raceId, uid, seen);
  const host = hostOf(entries.sort((a, b) => a.enteredAt - b.enteredAt).slice(0, MAX_FIELD), seen);
  if (host?.uid !== uid) return NextResponse.json({ ok: false, error: host ? `${host.owner} is the host, so they start the race.` : "There's no host right now." }, { status: 403 });
  const at = await startNow(raceId);
  if (at === null) return NextResponse.json({ ok: true, already: true });
  const p = await loadPlayer(uid);
  await s.addChat({ nickname: "Track Announcer", kind: "system", at: Date.now() / 1000, text: `🚩 ${p.nickname} is starting ${getCard(raceId).name}: gates open in ${HOST_START} seconds.` });
  return NextResponse.json({ ok: true, postTime: at });
}
