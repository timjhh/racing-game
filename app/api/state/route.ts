import { NextResponse } from "next/server";
import { announce, canClaimAllowance, currentUid, getResult, loadPlayer } from "@/lib/game";
import { ENTRY_LOCK, RACE_INTERVAL, RACE_WINDOW, getCard, postTime, schedule } from "@/lib/schedule";
import { store, usingSharedStore } from "@/lib/store";
import { cardView, rules } from "@/lib/views";
import { normStats } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const uid = await currentUid();
  const player = await loadPlayer(uid);
  await announce();
  const sch = schedule();
  const s = store();

  // Lobby: who is waiting. Builds stay hidden until the gates open.
  let lobby = null;
  if (sch.lobby !== null) {
    const entries = (await s.getEntries(sch.lobby)).sort((a, b) => a.enteredAt - b.enteredAt);
    const mine = entries.find((e) => e.uid === uid);
    lobby = {
      raceId: sch.lobby,
      postTime: postTime(sch.lobby),
      closesAt: postTime(sch.lobby) - ENTRY_LOCK,
      open: sch.entriesOpen,
      card: cardView(getCard(sch.lobby)),
      entrants: entries.map((e) => ({ name: e.name, owner: e.owner, silk: e.silk, trim: e.trim, coat: e.coat, you: e.uid === uid })),
      myEntry: mine ? { name: mine.name, silk: mine.silk, trim: mine.trim, coat: mine.coat, stats: normStats(mine.stats), trait: mine.trait, style: mine.style, plan: mine.plan } : null,
    };
  }

  const lastRes = await getResult(sch.lastFinished);
  const last = lastRes
    ? {
        raceId: sch.lastFinished,
        card: cardView(getCard(sch.lastFinished)),
        exhibition: lastRes.exhibition,
        order: lastRes.res.order.map((lane) => {
          const f = lastRes.field[lane];
          return { name: f.name, owner: f.owner, silk: f.silk, trim: f.trim, coat: f.coat, pacer: !!f.pacer, time: lastRes.res.times[lane], you: f.uid === uid };
        }),
      }
    : { raceId: sch.lastFinished, card: cardView(getCard(sch.lastFinished)), exhibition: false, order: [] };

  return NextResponse.json({
    now: sch.now,
    config: { raceInterval: RACE_INTERVAL, raceWindow: RACE_WINDOW, entryLock: ENTRY_LOCK, sharedStore: usingSharedStore() },
    rules,
    live: sch.live !== null ? { raceId: sch.live, postTime: postTime(sch.live), card: cardView(getCard(sch.live)) } : null,
    lobby,
    nextPost: sch.nextPost,
    last,
    player: {
      nickname: player.nickname, balance: player.balance, history: player.history.slice(0, 12),
      totals: player.totals, canClaimAllowance: canClaimAllowance(player), lastBuild: player.lastBuild ?? null,
    },
    leaderboard: await s.leaderboard(8),
  });
}
