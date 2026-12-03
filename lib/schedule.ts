// The race clock. A race goes off every 15 minutes, on the quarter hour (UTC-aligned).
import { createHash, createHmac } from "crypto";
import { makeCard } from "./engine";

// RACE_INTERVAL_SECONDS can shorten the cycle for local testing (must stay above RACE_WINDOW + 60).
export const RACE_INTERVAL = Math.max(Number(process.env.RACE_INTERVAL_SECONDS) || 15 * 60, 260);
export const RACE_WINDOW = 200; // seconds the track is live after post time
export const ENTRY_LOCK = 15; // entries close this many seconds before post

// RACE_SECRET keeps upcoming race cards unpredictable. Without it, derive one from the (private) database URL.
const SECRET =
  process.env.RACE_SECRET ||
  (process.env.DATABASE_URL ? createHash("sha256").update(`race-secret:${process.env.DATABASE_URL}`).digest("hex") : "dev-secret-change-me");
export const seedFor = (label: string) => createHmac("sha256", SECRET).update(label).digest("hex");
export const hashOf = (s: string) => createHash("sha256").update(s).digest("hex");

export const nowSec = () => Date.now() / 1000;
export const postTime = (raceId: number) => raceId * RACE_INTERVAL;
export const finishTime = (raceId: number) => postTime(raceId) + RACE_WINDOW;
export const getCard = (raceId: number) => makeCard(raceId, seedFor(`card:${raceId}`));

export function schedule(now = nowSec()) {
  const k = Math.floor(now / RACE_INTERVAL);
  const live = now - postTime(k) < RACE_WINDOW ? k : null;
  // Entries for the next race open once the current one has finished, so the lobby never overlaps a live race.
  const lobby = live === null ? k + 1 : null;
  return {
    now,
    live,
    lastFinished: live === null ? k : k - 1,
    lobby,
    nextPost: postTime(k + 1),
    entriesOpen: lobby !== null && now < postTime(lobby) - ENTRY_LOCK,
  };
}
