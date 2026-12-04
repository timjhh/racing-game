// Players, race entries, results and announcements. Carrots are bought and spent; races award
// trophies, badges and experience, never carrots.
import { cookies } from "next/headers";
import { randomBytes, randomUUID } from "crypto";
import { BADGES, COSMETICS, CosmeticSlot, ENTRY_FEE, FIELD_SIZE, MAX_FIELD, XP, cleanLook } from "./data";
import { Build, MAX_CARDS, RaceResult, Runner, aiHorses, cardsOf, simulate, validateBuild } from "./engine";
import { ENTRY_LOCK, LOBBY_TIME, RACE_WINDOW, getCard, getDraft, lobbySeen, markSeen, nowSec, postTime, schedule, startClock, stopClock } from "./schedule";
import { Entry, Player, store } from "./store";

// Guests start with 100 carrots, enough for one race. Signing in with Google adds 1,000 more, once;
// after that, players buy more.
export const START_BALANCE = 100;
export const SIGNUP_BONUS = 1000;
const ECONOMY_VERSION = 3;

const UID_COOKIE = "rg_uid";
export async function currentUid(): Promise<string> {
  const jar = await cookies();
  let uid = jar.get(UID_COOKIE)?.value;
  if (!uid || !/^[a-f0-9-]{36}$/.test(uid)) {
    uid = randomUUID();
    await setUid(uid);
  }
  return uid;
}
/** Switch this browser to another player (after a sign-in), or to a fresh one (after signing out). */
export async function setUid(uid: string) {
  const jar = await cookies();
  jar.set(UID_COOKIE, uid, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
}

export async function loadPlayer(uid: string): Promise<Player> {
  const s = store();
  let p = await s.getPlayer(uid);
  if (!p) {
    p = {
      uid,
      nickname: `Rider-${uid.slice(0, 4).toUpperCase()}`,
      balance: START_BALANCE,
      createdAt: nowSec(),
      lastAllowance: 0,
      lastChatAt: 0,
      history: [],
      totals: { races: 0, wins: 0, podiums: 0, prizes: 0, xp: 0 },
      v: ECONOMY_VERSION,
      owned: [],
      look: {},
      badges: [],
    };
    await s.savePlayer(p);
  }
  let changed = false;
  if ((p.v ?? 1) < ECONOMY_VERSION) {
    // Play carrots from the free-play days don't carry over into bought carrots. Records stay.
    if ((p.v ?? 1) < 2) p.balance = 0;
    // The free first race became starting carrots: everyone gets them once, on top of what they bought.
    p.balance += START_BALANCE;
    delete p.freeRaceUsed;
    p.v = ECONOMY_VERSION;
    p.totals.xp ??= p.totals.races * XP.race;
    changed = true;
  }
  if (!p.payId) {
    p.payId = randomBytes(6).toString("hex");
    await s.setLink(`pay:${p.payId}`, p.uid);
    changed = true;
  }
  if (await settle(p)) changed = true;
  if (changed) await s.savePlayer(p);
  return p;
}

/** Add bought carrots once per payment. `key` is the payment's own id, so a retry can't credit twice. */
export async function creditCarrots(uid: string, carrots: number, key: string, via: string): Promise<boolean> {
  const s = store();
  if (!(await s.claimLink(`paid:${key}`, uid))) return false;
  const p = await loadPlayer(uid);
  p.balance += carrots;
  p.purchases = [{ key, carrots, via, at: nowSec() }, ...(p.purchases ?? [])].slice(0, 50);
  await s.savePlayer(p);
  await s.addChat({ nickname: "Paddock", kind: "system", at: nowSec(), text: `🥕 ${p.nickname} stocked up on carrots.` });
  return true;
}

export async function uidForPayId(payId: string) {
  return /^[a-f0-9]{12}$/.test(payId) ? store().getLink(`pay:${payId}`) : null;
}

// ---------- cosmetics ----------

export async function buyCosmetic(p: Player, id: string) {
  const c = COSMETICS[id];
  if (!c) throw new Error("That item isn't in the tack shop.");
  p.owned ??= [];
  if (p.owned.includes(id)) throw new Error("You already own that.");
  if (p.balance < c.price) throw new Error(`You need ${c.price.toLocaleString()} carrots for that.`);
  p.balance -= c.price;
  p.owned.push(id);
  p.look = { ...(p.look ?? {}), [c.slot]: id };
  await store().savePlayer(p);
}

export async function wearCosmetic(p: Player, slot: CosmeticSlot, id: string | null) {
  const look = { ...(p.look ?? {}) };
  if (id === null) delete look[slot];
  else look[slot] = id;
  p.look = cleanLook(look, p.owned ?? []);
  await store().savePlayer(p);
}

function awardBadges(p: Player): boolean {
  p.badges ??= [];
  let changed = false;
  for (const b of BADGES) {
    if (!p.badges.some((x) => x.id === b.id) && b.test(p.totals)) {
      p.badges.push({ id: b.id, at: nowSec() });
      changed = true;
    }
  }
  return changed;
}

// ---------- results ----------

export type FullResult = { field: (Runner & { uid?: string })[]; res: RaceResult; exhibition: boolean };
const g = globalThis as unknown as { __results?: Map<number, FullResult | null> };
const results = (g.__results ??= new Map());

/** The race's field and result. Only available once entries are locked. */
export async function getResult(raceId: number): Promise<FullResult | null> {
  if (results.has(raceId)) return results.get(raceId)!;
  const post = await postTime(raceId);
  if (post === null) return null; // its clock never started, so it never ran
  if (nowSec() < post - ENTRY_LOCK) throw new Error("Entries are still open.");
  const entries = (await store().getEntries(raceId)).sort((a, b) => a.enteredAt - b.enteredAt).slice(0, MAX_FIELD);
  let out: FullResult | null = null;
  if (entries.length) {
    const card = getCard(raceId);
    // Bots fill the gate up to FIELD_SIZE. Every race counts: there are no exhibitions any more.
    const field: (Runner & { uid?: string })[] = [...entries, ...botsFor(raceId, entries.length)];
    out = { field, res: simulate(card, field, { record: true }), exhibition: false };
  }
  results.set(raceId, out);
  for (const k of results.keys()) if (k < raceId - 50) results.delete(k);
  return out;
}

/** The bots that fill a race with `players` entered: the same seeded bots, one fewer per player. */
export function botsFor(raceId: number, players: number) {
  return players > 0 ? aiHorses(Math.max(0, FIELD_SIZE - players), getCard(raceId)) : [];
}

async function settle(p: Player): Promise<boolean> {
  let changed = false;
  const streakNews: string[] = [];
  const refund = (h: Player["history"][number]) => {
    h.status = "refunded";
    if (h.fee) p.balance += h.fee;
  };
  // Oldest first, so a streak builds in race order.
  const pending = p.history.filter((h) => h.status === "entered").sort((a, b) => a.raceId - b.raceId);
  const sch = pending.length ? await schedule() : null;
  for (const h of pending) {
    // Still waiting in the lobby or on the track.
    if (h.raceId >= sch!.raceId) continue;
    const post = await postTime(h.raceId);
    if (post !== null && nowSec() < post + RACE_WINDOW) continue;
    const r = await getResult(h.raceId);
    const lane = r ? r.field.findIndex((f) => f.uid === p.uid) : -1;
    changed = true;
    if (!r || lane < 0) {
      // It waited in line and was moved into a later race: follow it there.
      const moved = await movedTo(h.raceId, p.uid);
      if (moved !== null) {
        h.raceId = moved;
        continue;
      }
      refund(h);
      continue;
    }
    const place = r.res.order.indexOf(lane) + 1;
    h.place = place;
    h.field = r.field.length;
    h.exhibition = r.exhibition;
    p.totals.races++;
    let xp = XP.race;
    if (r.exhibition) {
      // Bot horses fill the gate: the run counts for experience, but no trophies, and the fee comes back.
      refund(h);
    } else {
      h.status = "done";
      // Places count every horse, bots included. A place a bot takes just goes unclaimed.
      const ran = r.field[lane];
      if (place <= 3) {
        // Top three keeps the streak going: the horse keeps every card it raced with, up to MAX_CARDS in all
        // next time (the oldest falls off when it's full).
        const races = (p.streak?.races ?? 0) + 1;
        p.streak = { cards: cardsOf(ran).slice(-(MAX_CARDS - 1)), races };
        p.totals.bestStreak = Math.max(p.totals.bestStreak ?? 0, races);
        if (races >= 2)
          streakNews.push(`🔥 ${ran.name} is on a ${races}-race streak and carries ${p.streak.cards.length} cards into the next race.`);
      } else if (p.streak) {
        if (p.streak.races >= 2) streakNews.push(`💨 ${ran.name}'s ${p.streak.races}-race streak ends, and its cards go back in the deck.`);
        delete p.streak;
      }
      if (place <= 3) {
        const card = getCard(h.raceId);
        h.trophy = (["gold", "silver", "bronze"] as const)[place - 1];
        p.totals[h.trophy] = (p.totals[h.trophy] ?? 0) + 1;
        p.totals.podiums++;
        xp += XP.place[place - 1];
        if (place === 1) {
          p.totals.wins++;
          if (card.weather === "Rain") p.totals.rainWins = (p.totals.rainWins ?? 0) + 1;
          if (card.distance >= 2400) p.totals.longWins = (p.totals.longWins ?? 0) + 1;
        }
      }
    }
    h.xp = xp;
    p.totals.xp = (p.totals.xp ?? 0) + xp;
  }
  if (awardBadges(p)) changed = true;
  for (const text of streakNews) await store().addChat({ nickname: "Paddock", kind: "system", at: nowSec(), text });
  return changed;
}

// ---------- entering ----------

export async function enter(p: Player, raceId: number, build: Build): Promise<Entry> {
  const sch = await schedule(true);
  if (sch.lobby !== raceId || !sch.entriesOpen) throw new Error("Entries are closed for that race.");
  const card = getCard(raceId);
  const carried = p.streak?.cards ?? [];
  const err = validateBuild(build, getDraft(raceId, p.uid, carried));
  if (err) throw new Error(err);
  const s = store();
  const entries = await s.getEntries(raceId);
  const existing = entries.find((e) => e.uid === p.uid);
  // A full race doesn't turn anyone away: later entries wait in line and run in the next race.
  const line = existing ? 0 : Math.max(0, entries.length - MAX_FIELD + 1);
  // Every entry costs carrots; new players start with enough for ten races.
  const fee = existing ? existing.fee : ENTRY_FEE;
  if (!existing && p.balance < fee) throw new Error(`You need ${fee} carrots to enter. Grab a carrot pack first.`);
  const clean: Build = {
    name: build.name.trim(), silk: build.silk, trim: build.trim, stats: { grit: build.stats.grit, whimsy: build.stats.whimsy, spirit: build.stats.spirit },
    trait: build.trait, style: build.style, plan: [...build.plan] as Build["plan"],
    ...(build.coat !== undefined ? { coat: build.coat } : {}),
    ...(carried.length ? { carried: [...carried] } : {}),
  };
  const look = cleanLook(p.look, p.owned ?? []);
  const entry: Entry = { ...clean, uid: p.uid, owner: p.nickname, enteredAt: existing?.enteredAt ?? nowSec(), fee, ...(Object.keys(look).length ? { look } : {}) };
  await s.putEntry(raceId, entry);
  await markSeen(raceId, p.uid, await lobbySeen(raceId));
  if (!existing) {
    p.balance -= fee;
    p.history = [{ raceId, horse: clean.name, status: "entered" as const, fee }, ...p.history].slice(0, 30);
    await s.addChat({ nickname: "Paddock", kind: "system", at: nowSec(), text: line
      ? `🎟️ ${p.nickname} ponied up ${clean.name}, number ${line} in line for the next race.`
      : `🐎 ${p.nickname} ponied up and entered ${clean.name}.` });
    // The first horse in starts the clock.
    if (await startClock(raceId))
      await s.addChat({ nickname: "Track Announcer", kind: "system", at: nowSec(), text: `⏱️ The clock is running for ${card.name}: gates open in ${Math.round(LOBBY_TIME / 60)} minute${Math.round(LOBBY_TIME / 60) === 1 ? "" : "s"}.` });
  } else {
    const h = p.history.find((x) => x.raceId === raceId);
    if (h) h.horse = clean.name;
  }
  const { carried: _carried, ...lastBuild } = clean;
  p.lastBuild = lastBuild;
  await s.savePlayer(p);
  return entry;
}

export async function withdraw(p: Player, raceId: number) {
  const sch = await schedule(true);
  if (sch.lobby !== raceId || !sch.entriesOpen) throw new Error("Entries are locked for that race.");
  const s = store();
  const entries = await s.getEntries(raceId);
  const mine = entries.find((e) => e.uid === p.uid);
  if (!mine) throw new Error("You're not entered in that race.");
  await s.removeEntry(raceId, p.uid);
  const h = p.history.find((x) => x.raceId === raceId && x.status === "entered");
  if (h) h.status = "withdrawn";
  const fee = mine.fee ?? ENTRY_FEE;
  if (fee > 0) p.balance += fee;
  await s.savePlayer(p);
  // Nobody left: stop the clock until someone enters again.
  if ((await s.getEntries(raceId)).length === 0) {
    await stopClock(raceId);
    await s.addChat({ nickname: "Track Announcer", kind: "system", at: nowSec(), text: `⏸️ The gate is empty again, so the clock for ${getCard(raceId).name} has stopped.` });
  }
}

// ---------- the line for full races ----------

/** The race a queued entry was moved into from `raceId`, or null. */
async function movedTo(raceId: number, uid: string): Promise<number | null> {
  for (let next = raceId + 1; next <= raceId + 5; next++) {
    const e = (await store().getEntries(next)).find((x) => x.uid === uid);
    if (e) return e.queuedFrom !== undefined && e.queuedFrom >= raceId ? next : null;
  }
  return null;
}

/** Once a race's gates open, the horses waiting in line past MAX_FIELD move into the next race, first in
 *  line first, keeping their entry. That race's clock starts so its gates open LOBBY_TIME after its lobby does. */
async function carryQueue(raceId: number, livePost: number) {
  const s = store();
  const next = raceId + 1;
  const nextPost = await postTime(next);
  if (nextPost !== null && nowSec() >= nextPost - ENTRY_LOCK) return; // too late: the next race is already locked
  const entries = (await s.getEntries(raceId)).sort((a, b) => a.enteredAt - b.enteredAt);
  const waiting = entries.slice(MAX_FIELD);
  if (!waiting.length || !(await s.setOnce(`queue:${raceId}`))) return;
  for (const e of waiting) {
    await s.putEntry(next, { ...e, queuedFrom: raceId });
    await s.removeEntry(raceId, e.uid);
  }
  await s.claimLink(`post:${next}`, String(Math.ceil(Math.max(livePost + RACE_WINDOW, nowSec()) + LOBBY_TIME)));
  const n = waiting.length;
  await s.addChat({ nickname: "Track Announcer", kind: "system", at: nowSec(), text: `🎟️ ${n} horse${n === 1 ? "" : "s"} waiting in line move${n === 1 ? "s" : ""} into ${getCard(next).name}, which opens when this race finishes.` });
}

// ---------- chat announcements ----------

export async function announce() {
  const s = store();
  const sch = await schedule();
  if (sch.live !== null) await carryQueue(sch.live, sch.livePost!);
  if (sch.live !== null && (await s.setOnce(`start:${sch.live}`))) {
    const r = await getResult(sch.live);
    const card = getCard(sch.live);
    const text = !r
      ? `No horses entered ${card.name}, so the track is quiet this time.`
      : `🔔 They're off in ${card.name}: ${r.field.length} runners over ${card.distance}m${r.exhibition ? " (exhibition run with bot horses: no trophies, fees refunded)" : (() => { const b = r.field.filter((f) => f.pacer).length; return b ? `, ${b} of them bot${b === 1 ? "" : "s"}` : ""; })()}.`;
    await s.addChat({ nickname: "Track Announcer", kind: "system", at: sch.livePost!, text });
  }
  const done = sch.lastFinished;
  const donePost = await postTime(done);
  if (donePost !== null && nowSec() >= donePost + RACE_WINDOW && (await s.setOnce(`result:${done}`))) {
    const r = await getResult(done);
    if (r) {
      const card = getCard(done);
      const top = r.res.order.slice(0, 3).map((lane, i) => `${["1st", "2nd", "3rd"][i]} ${r.field[lane].name}${r.field[lane].pacer ? "" : ` (${r.field[lane].owner})`}`);
      await s.addChat({ nickname: "Track Announcer", kind: "system", at: donePost + RACE_WINDOW, text: `🏁 ${card.name}: ${top.join(", ")}. ${(await postTime(done + 1)) !== null ? "The lobby for the next race is open, and the horses that waited in line are already in it." : "The lobby for the next race is open, and its clock starts when the first horse enters."}` });
    }
  }
}
