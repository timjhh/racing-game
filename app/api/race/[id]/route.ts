import { NextResponse } from "next/server";
import { currentUid, getResult } from "@/lib/game";
import { FRAME_STEP, cardsOf, shownProp, propsOf } from "@/lib/engine";
import { TRAITS, EFFORT, normStats } from "@/lib/data";
import { getCard, nowSec, postTime, RACE_WINDOW } from "@/lib/schedule";
import { cardView } from "@/lib/views";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const raceId = Number(id);
  if (!Number.isInteger(raceId) || raceId < 0) return NextResponse.json({ error: "Bad race id" }, { status: 400 });
  // Nothing about the field is revealed until the gates open.
  const post = await postTime(raceId);
  if (post === null || nowSec() < post) return NextResponse.json({ error: "This race has not started yet." }, { status: 403 });
  const uid = await currentUid();
  const r = await getResult(raceId);
  if (!r) return NextResponse.json({ raceId, empty: true, card: cardView(getCard(raceId)) });
  return NextResponse.json({
    raceId,
    postTime: post,
    raceWindow: RACE_WINDOW,
    frameStep: FRAME_STEP,
    exhibition: r.exhibition,
    card: cardView(getCard(raceId)),
    runners: r.field.map((f) => ({
      name: f.name, owner: f.owner, silk: f.silk, trim: f.trim, coat: f.coat, look: (f as { look?: object }).look ?? {}, pacer: !!f.pacer, you: f.uid === uid,
      stats: normStats(f.stats), trait: cardsOf(f).map((t) => TRAITS[t].name).join(" + "), cards: cardsOf(f).length, prop: shownProp(f), props: propsOf(f), style: f.style, plan: f.plan.map((e) => EFFORT[e].name),
    })),
    frames: r.res.frames,
    energy: r.res.energy,
    events: r.res.events,
    order: r.res.order,
    times: r.res.times,
    duration: r.res.duration,
  });
}
