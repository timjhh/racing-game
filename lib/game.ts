// Players, contest entries, results and announcements. All money here is play chips.
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { ENTRY_FEE, MAX_FIELD, MIN_FOR_PRIZES, PRIZES } from "./data";
import { Build, RaceResult, Runner, aiHorses, simulate, validateBuild } from "./engine";
import { ENTRY_LOCK, finishTime, getCard, nowSec, postTime, schedule } from "./schedule";
import { Entry, Player, store } from "./store";

export const START_BALANCE = 1000;
export const ALLOWANCE = 500;
export const ALLOWANCE_BELOW = ENTRY_FEE;
export const ALLOWANCE_EVERY = 60 * 60;

export async function currentUid(): Promise<string> {
  const jar = await cookies();
  let uid = jar.get("rg_uid")?.value;
  if (!uid || !/^[a-f0-9-]{36}$/.test(uid)) {
    uid = randomUUID();
    jar.set("rg_uid", uid, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return uid;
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
      totals: { races: 0, wins: 0, podiums: 0, prizes: 0 },
    };
    await s.savePlayer(p);
  }
  if (await settle(p)) await s.savePlayer(p);
  return p;
}

export const canClaimAllowance = (p: Player) =>
  p.balance < ALLOWANCE_BELOW && nowSec() - p.lastAllowance > ALLOWANCE_EVERY && !p.history.some((h) => h.status === "entered");

// ---------- results ----------

export type FullResult = { field: (Runner & { uid?: string })[]; res: RaceResult; exhibition: boolean };
const g = globalThis as unknown as { __results?: Map<number, FullResult | null> };
const results = (g.__results ??= new Map());

/** The race's field and result. Only available once entries are locked. */
export async function getResult(raceId: number): Promise<FullResult | null> {
  if (nowSec() < postTime(raceId) - ENTRY_LOCK) throw new Error("Entries are still open.");
  if (results.has(raceId)) return results.get(raceId)!;
  const entries = (await store().getEntries(raceId)).sort((a, b) => a.enteredAt - b.enteredAt).slice(0, MAX_FIELD);
  let out: FullResult | null = null;
  if (entries.length) {
    const exhibition = entries.length < MIN_FOR_PRIZES;
    const card = getCard(raceId);
    // Too few players for prizes: AI horses fill the gate to three, and everyone is refunded.
    const field: (Runner & { uid?: string })[] = exhibition ? [...entries, ...aiHorses(MIN_FOR_PRIZES - entries.length, card)] : entries;
    out = { field, res: simulate(card, field, { record: true }), exhibition };
  }
  results.set(raceId, out);
  for (const k of results.keys()) if (k < raceId - 50) results.delete(k);
  return out;
}

async function settle(p: Player): Promise<boolean> {
  let changed = false;
  for (const h of p.history) {
    if (h.status !== "entered" || nowSec() < finishTime(h.raceId)) continue;
    const r = await getResult(h.raceId);
    const lane = r ? r.field.findIndex((f) => f.uid === p.uid) : -1;
    changed = true;
    if (!r || lane < 0) {
      h.status = "refunded";
      p.balance += ENTRY_FEE;
      continue;
    }
    const place = r.res.order.indexOf(lane) + 1;
    h.place = place;
    h.field = r.field.length;
    h.exhibition = r.exhibition;
    p.totals.races++;
    if (place === 1) p.totals.wins++;
    if (r.exhibition) {
      h.status = "refunded";
      p.balance += ENTRY_FEE;
    } else {
      h.status = "done";
      // Pacers never run in prize races, so places count only real entrants.
      const prize = PRIZES[place - 1] ?? 0;
      h.prize = prize;
      p.balance += prize;
      p.totals.prizes += prize;
      if (place <= 3) p.totals.podiums++;
    }
  }
  return changed;
}

// ---------- entering ----------

export async function enter(p: Player, raceId: number, build: Build): Promise<Entry> {
  const sch = schedule();
  if (sch.lobby !== raceId || !sch.entriesOpen) throw new Error("Entries are closed for that race.");
  const card = getCard(raceId);
  const err = validateBuild(build, card);
  if (err) throw new Error(err);
  const s = store();
  const entries = await s.getEntries(raceId);
  const existing = entries.find((e) => e.uid === p.uid);
  if (!existing && entries.length >= MAX_FIELD) throw new Error("This race is full. Try the next one.");
  if (!existing && p.balance < ENTRY_FEE) throw new Error(`You need ${ENTRY_FEE} carrots to enter.`);
  const clean: Build = {
    name: build.name.trim(), silk: build.silk, trim: build.trim, stats: { grit: build.stats.grit, whimsy: build.stats.whimsy, spirit: build.stats.spirit },
    trait: build.trait, style: build.style, plan: [...build.plan] as Build["plan"],
    ...(build.coat !== undefined ? { coat: build.coat } : {}),
  };
  const entry: Entry = { ...clean, uid: p.uid, owner: p.nickname, enteredAt: existing?.enteredAt ?? nowSec(), fee: ENTRY_FEE };
  await s.putEntry(raceId, entry);
  if (!existing) {
    p.balance -= ENTRY_FEE;
    p.history = [{ raceId, horse: clean.name, status: "entered" as const }, ...p.history].slice(0, 30);
    await s.addChat({ nickname: "Paddock", kind: "system", at: nowSec(), text: `🐎 ${p.nickname} ponied up and entered ${clean.name}.` });
  } else {
    const h = p.history.find((x) => x.raceId === raceId);
    if (h) h.horse = clean.name;
  }
  p.lastBuild = clean;
  await s.savePlayer(p);
  return entry;
}

export async function withdraw(p: Player, raceId: number) {
  const sch = schedule();
  if (sch.lobby !== raceId || !sch.entriesOpen) throw new Error("Entries are locked for that race.");
  const s = store();
  const entries = await s.getEntries(raceId);
  if (!entries.some((e) => e.uid === p.uid)) throw new Error("You're not entered in that race.");
  await s.removeEntry(raceId, p.uid);
  const h = p.history.find((x) => x.raceId === raceId && x.status === "entered");
  if (h) h.status = "withdrawn";
  p.balance += ENTRY_FEE;
  await s.savePlayer(p);
}

// ---------- chat announcements ----------

export async function announce() {
  const s = store();
  const sch = schedule();
  if (sch.live !== null && (await s.setOnce(`start:${sch.live}`))) {
    const r = await getResult(sch.live);
    const card = getCard(sch.live);
    const text = !r
      ? `No horses entered ${card.name}, so the track is quiet this time.`
      : `🔔 They're off in ${card.name}: ${r.field.length} runners over ${card.distance}m${r.exhibition ? " (exhibition run with bot horses, fees refunded)" : ""}.`;
    await s.addChat({ nickname: "Track Announcer", kind: "system", at: postTime(sch.live), text });
  }
  const done = sch.lastFinished;
  if (nowSec() >= finishTime(done) && (await s.setOnce(`result:${done}`))) {
    const r = await getResult(done);
    if (r) {
      const card = getCard(done);
      const top = r.res.order.slice(0, 3).map((lane, i) => `${["1st", "2nd", "3rd"][i]} ${r.field[lane].name} (${r.field[lane].owner})`);
      await s.addChat({ nickname: "Track Announcer", kind: "system", at: finishTime(done), text: `🏁 ${card.name}: ${top.join(", ")}. The lobby for the next race is open.` });
    }
  }
}
