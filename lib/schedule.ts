// The race clock. Races are numbered one after another. A race's clock only starts once its first
// horse enters: from then the lobby counts down LOBBY_TIME to the gates. While nobody has entered,
// the lobby just waits, with no countdown and no race.
import { createHash, createHmac } from "crypto";
import { Card, drawCards, makeCard } from "./engine";
import type { TraitId } from "./data";
import { store } from "./store";

// Race ids from the old fixed 15-minute clock were the quarter-hour number. New ids carry on from there.
const OLD_SLOT = 15 * 60;
export const RACE_WINDOW = 200; // seconds the track is live after post time
export const ENTRY_LOCK = 15; // entries close this many seconds before post
// How long the lobby counts down once the first horse is in. LOBBY_SECONDS can shorten it for testing.
export const LOBBY_TIME = Math.max(Number(process.env.LOBBY_SECONDS) || 10 * 60, 60);

// RACE_SECRET keeps upcoming race cards unpredictable. Without it, derive one from the (private) database URL.
const SECRET =
  process.env.RACE_SECRET ||
  (process.env.DATABASE_URL ? createHash("sha256").update(`race-secret:${process.env.DATABASE_URL}`).digest("hex") : "dev-secret-change-me");
export const seedFor = (label: string) => createHmac("sha256", SECRET).update(label).digest("hex");
export const hashOf = (s: string) => createHash("sha256").update(s).digest("hex");

export const nowSec = () => Date.now() / 1000;
export const getCard = (raceId: number): Card => makeCard(raceId, seedFor(`card:${raceId}`));
/** The three trait cards one player is dealt for one race. Everyone gets their own hand, minus any cards
 *  their horse already carries from a streak. */
export const getDraft = (raceId: number, uid: string, carried: TraitId[] = []): TraitId[] =>
  drawCards(getCard(raceId), seedFor(`draft:${raceId}:${uid}`), carried);

/** When a race's gates open, or null if its clock never started (nobody entered). */
export async function postTime(raceId: number): Promise<number | null> {
  const v = await store().getLink(`post:${raceId}`);
  return v ? Number(v) : null;
}
export async function finishTime(raceId: number): Promise<number | null> {
  const p = await postTime(raceId);
  return p === null ? null : p + RACE_WINDOW;
}

export type Schedule = {
  now: number;
  raceId: number; // the race being entered or run now
  live: number | null; // the race on the track
  livePost: number | null;
  lobby: number | null; // the race taking entries
  lobbyPost: number | null; // null while nobody has entered: the clock isn't running
  entriesOpen: boolean;
  lastFinished: number;
};

async function currentId(): Promise<number> {
  const s = store();
  const v = await s.getLink("race:current");
  if (v) return Number(v);
  await s.claimLink("race:current", String(Math.floor(nowSec() / OLD_SLOT) + 1));
  return Number(await s.getLink("race:current"));
}

const g = globalThis as unknown as { __sched?: { at: number; v: Schedule } };

export async function schedule(fresh = false): Promise<Schedule> {
  const now = nowSec();
  if (!fresh && g.__sched && now - g.__sched.at < 1) return { ...g.__sched.v, now };
  const s = store();
  let id = await currentId();
  let post = await postTime(id);
  // Step past races that have finished. The first request to see one finish moves the pointer on.
  for (let i = 0; i < 10 && post !== null && now >= post + RACE_WINDOW; i++) {
    if (await s.claimLink(`advance:${id}`, "1")) await s.setLink("race:current", String(id + 1));
    id += 1;
    post = await postTime(id);
  }
  const live = post !== null && now >= post;
  const v: Schedule = {
    now,
    raceId: id,
    live: live ? id : null,
    livePost: live ? post : null,
    lobby: live ? null : id,
    lobbyPost: live ? null : post,
    entriesOpen: !live && (post === null || now < post - ENTRY_LOCK),
    lastFinished: id - 1,
  };
  g.__sched = { at: now, v };
  return v;
}

/** The first horse is in: start the countdown. Returns true if this call started it. */
export async function startClock(raceId: number): Promise<boolean> {
  const started = await store().claimLink(`post:${raceId}`, String(Math.ceil(nowSec() + LOBBY_TIME)));
  g.__sched = undefined;
  return started;
}
/** The last horse left before the gates: stop the countdown. */
export async function stopClock(raceId: number) {
  await store().deleteLink(`post:${raceId}`);
  g.__sched = undefined;
}
