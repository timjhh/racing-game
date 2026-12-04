import { NextResponse } from "next/server";
import { SIGNUP_BONUS, announce, botsFor, currentUid, getResult, loadPlayer } from "@/lib/game";
import { paymentsConfig } from "@/lib/payments";
import { googleReady } from "@/lib/google";
import { mppMode } from "@/lib/mpp";
import { agentList } from "@/lib/agents";
import { ENTRY_LOCK, LOBBY_TIME, RACE_WINDOW, getCard, getDraft, hostOf, lobbySeen, markSeen, schedule } from "@/lib/schedule";
import { store, usingSharedStore } from "@/lib/store";
import { cardView, draftView, rules } from "@/lib/views";
import { MAX_FIELD, levelFor, normStats, xpForLevel } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const uid = await currentUid();
  const player = await loadPlayer(uid);
  await announce();
  const sch = await schedule();
  const s = store();
  const xpOf = player.totals.xp ?? 0;

  // Lobby: who is waiting. Builds stay hidden until the gates open.
  let lobby = null;
  if (sch.lobby !== null) {
    const entries = (await s.getEntries(sch.lobby)).sort((a, b) => a.enteredAt - b.enteredAt);
    const mine = entries.find((e) => e.uid === uid);
    // Who still has the game open decides the host. Only entered players count.
    const seen = entries.length ? await lobbySeen(sch.lobby) : {};
    if (mine && sch.entriesOpen) await markSeen(sch.lobby, uid, seen);
    // Only horses in the race itself can host; anyone past MAX_FIELD is waiting in line for the next race.
    const racing = entries.slice(0, MAX_FIELD);
    const host = hostOf(racing, seen);
    const myLine = mine ? Math.max(0, entries.indexOf(mine) - MAX_FIELD + 1) : 0;
    lobby = {
      raceId: sch.lobby,
      // null while nobody has entered: the clock only starts with the first horse.
      postTime: sch.lobbyPost,
      closesAt: sch.lobbyPost === null ? null : sch.lobbyPost - ENTRY_LOCK,
      open: sch.entriesOpen,
      card: cardView(getCard(sch.lobby)),
      myDraft: draftView(getDraft(sch.lobby, uid, player.streak?.cards)),
      entrants: [
        ...entries.map((e, i) => ({ name: e.name, owner: e.owner, silk: e.silk, trim: e.trim, coat: e.coat, look: e.look ?? {}, you: e.uid === uid, bot: false, line: Math.max(0, i - MAX_FIELD + 1) })),
        // Bots waiting to fill the gate: one leaves for each player who enters.
        ...botsFor(sch.lobby, racing.length).map((b) => ({ name: b.name, owner: "Bot", silk: b.silk, trim: b.trim, coat: b.coat, look: {}, you: false, bot: true })),
      ],
      host: host ? { owner: host.owner, name: host.name, you: host.uid === uid } : null,
      myEntry: mine ? { line: myLine, name: mine.name, silk: mine.silk, trim: mine.trim, coat: mine.coat, look: mine.look ?? {}, stats: normStats(mine.stats), trait: mine.trait, carried: mine.carried ?? [], style: mine.style, plan: mine.plan } : null,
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
          return { name: f.name, owner: f.owner, silk: f.silk, trim: f.trim, coat: f.coat, look: (f as { look?: object }).look ?? {}, pacer: !!f.pacer, time: lastRes.res.times[lane], you: f.uid === uid };
        }),
      }
    : { raceId: sch.lastFinished, card: cardView(getCard(sch.lastFinished)), exhibition: false, order: [] };

  return NextResponse.json({
    now: sch.now,
    config: { lobbyTime: LOBBY_TIME, raceWindow: RACE_WINDOW, entryLock: ENTRY_LOCK, sharedStore: usingSharedStore() },
    rules,
    live: sch.live !== null ? { raceId: sch.live, postTime: sch.livePost, card: cardView(getCard(sch.live)) } : null,
    lobby,
    nextPost: sch.lobbyPost,
    last,
    payments: { ...paymentsConfig(), crypto: mppMode() !== null, cryptoNetwork: mppMode(), google: googleReady() },
    player: {
      nickname: player.nickname, balance: player.balance, history: player.history.slice(0, 12),
      totals: player.totals, lastBuild: player.lastBuild ?? null,
      signupCarrots: player.signupBonus ? 0 : SIGNUP_BONUS, owned: player.owned ?? [], look: player.look ?? {}, badges: player.badges ?? [],
      xp: xpOf, level: levelFor(xpOf), levelFloor: xpForLevel(levelFor(xpOf)), levelNext: xpForLevel(levelFor(xpOf) + 1),
      streak: player.streak ? { races: player.streak.races, cards: draftView(player.streak.cards) } : null,
      payId: player.payId ?? null,
      agents: agentList(player),
      google: player.google ? { name: player.google.name ?? null, email: player.google.email ?? null } : null,
    },
    leaderboard: await s.leaderboard(8),
  });
}
