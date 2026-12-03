// The race engine. Fully deterministic: no dice are rolled during a race.
// The same field and the same conditions always produce the same result, so the
// players' builds and tactics decide who wins.
import {
  DISTANCES, EFFORT, Effort, GOINGS, Going, RACE_PREFIX, RACE_SUFFIX, STAT_BASE, STAT_KEYS, STAT_MAX,
  STAT_POINTS, StatKey, Style, normStats, TRAIT_IDS, TRAITS, TWISTS, TraitId, TwistId, Weather,
  PLAIN_TRAIT_IDS, PROP_IDS, PROP_BOOST,
} from "./data";
import { clamp, makeRng, pick, shuffle, weighted } from "./rng";

export type Stats = Record<StatKey, number>;

export type Build = {
  name: string;
  silk: string;
  trim: string;
  stats: Stats;
  trait: TraitId;
  style: Style;
  plan: [Effort, Effort, Effort]; // effort for each third of the race
  coat?: number; // index into the coat colours the horse is drawn with
  carried?: TraitId[]; // cards kept from a streak of top-three trophy finishes, oldest first (set by the server)
};

// A horse on a streak keeps every card it picked and adds one more each race, up to this many in all.
export const MAX_CARDS = 5;
/** Every card a horse races with: the ones its streak carries plus this race's pick. */
export const cardsOf = (b: { trait: TraitId; carried?: TraitId[] }): TraitId[] => [...(b.carried ?? []), b.trait];
/** The prop drawn on the horse: its newest one. */
/** Every prop the horse carries, oldest first. */
export const propsOf = (b: { trait: TraitId; carried?: TraitId[] }): TraitId[] => cardsOf(b).filter((t) => TRAITS[t]?.prop);
export const shownProp = (b: { trait: TraitId; carried?: TraitId[] }): TraitId | null =>
  [...cardsOf(b)].reverse().find((t) => TRAITS[t]?.prop) ?? null;

export const COAT_COUNT = 7;

export type Runner = Build & { owner: string; enteredAt: number; pacer?: boolean };

export type Card = {
  raceId: number;
  name: string;
  distance: number;
  going: Going;
  weather: Weather;
  twist: TwistId;
};

export type RaceEvent = { t: number; lane: number; kind: string; text: string };

export type RaceResult = {
  order: number[]; // lanes in finishing order
  times: number[]; // finish time per lane, seconds
  events: RaceEvent[];
  frames?: number[][]; // distance per lane every FRAME_STEP seconds
  energy?: number[][]; // energy left (0..100%) per lane every FRAME_STEP seconds
  duration: number;
};

export const SIM_DT = 0.25;
export const FRAME_STEP = 0.5;
export const MAX_RACE_TIME = 190;
const DRAIN_PER_M = 0.1;

// ---------- race cards (announced before entries open) ----------

export function makeCard(raceId: number, seed: string): Card {
  const r = makeRng(seed);
  const twist = weighted<TwistId>(r, [
    ["calm", 2], ["tailwind", 1], ["shadows", 1.5], ["sprint", 1.5], ["bramble", 1.5], ["feed", 1.5], ["uphill", 1.5], ["night", 1],
  ]);
  const weather = weighted<Weather>(r, [["Clear", 4], ["Windy", 2], ["Rain", 2], ["Fog", 1], ["Heatwave", 1], ["Snow", 1.5]]);
  let going: Going = pick(r, GOINGS);
  if (weather === "Snow") going = "Snowy";
  if (weather === "Rain" && (going === "Firm" || going === "Good")) going = r() < 0.5 ? "Soft" : "Heavy";
  if (weather === "Heatwave" && (going === "Soft" || going === "Heavy")) going = "Firm";
  return {
    raceId,
    name: `The ${pick(r, RACE_PREFIX)} ${pick(r, RACE_SUFFIX)}`,
    distance: pick(r, DISTANCES),
    going, weather, twist,
  };
}

// ---------- trait cards (each player draws their own) ----------

/** Props that suit today's conditions turn up three times as often. */
function propSuits(card: Card, t: TraitId) {
  const night = card.twist === "night";
  switch (t) {
    case "skis": return card.weather === "Snow";
    case "umbrella": return card.weather === "Rain";
    case "kite": return card.weather === "Windy";
    case "lantern": return card.weather === "Fog" || night;
    case "shades": return card.weather === "Heatwave" || card.weather === "Clear";
    case "springs": return card.going === "Firm" || card.going === "Good";
    default: return false;
  }
}

/** A player's hand for one race: two traits and one prop, drawn from their own seed. Cards the horse
 *  already carries from a streak are left out, so it never draws the same one twice. */
export function drawCards(card: Card, seed: string, exclude: TraitId[] = []): TraitId[] {
  const r = makeRng(seed);
  const traits = shuffle(r, PLAIN_TRAIT_IDS.filter((t) => !exclude.includes(t))).slice(0, 2);
  const prop = weighted<TraitId>(r, PROP_IDS.filter((t) => !exclude.includes(t)).map((t) => [t, propSuits(card, t) ? 3 : 1] as [TraitId, number]));
  return shuffle(r, [...traits, prop]);
}

/** Stats a horse actually races with: its points plus any stat props it carries (each one only once). */
export function raceStats(b: { stats: Partial<Record<string, number>>; trait: TraitId; carried?: TraitId[] }): Stats {
  const s = normStats(b.stats);
  const cards = cardsOf(b);
  if (cards.includes("horseshoes")) s.grit += PROP_BOOST;
  if (cards.includes("bedazzler")) s.whimsy += PROP_BOOST;
  if (cards.includes("poster")) s.spirit += PROP_BOOST;
  return s;
}

// ---------- validating a player's build ----------

export function validateBuild(b: Build, draft: TraitId[]): string | null {
  if (!/^[A-Za-z0-9 '.-]{2,24}$/.test(b.name?.trim() ?? "")) return "Give your horse a name of 2 to 24 letters, numbers or spaces.";
  let spent = 0;
  for (const k of STAT_KEYS) {
    const v = b.stats?.[k];
    if (!Number.isInteger(v) || v < STAT_BASE || v > STAT_MAX) return `Each stat must be a whole number from ${STAT_BASE} to ${STAT_MAX}.`;
    spent += v - STAT_BASE;
  }
  if (spent > STAT_POINTS) return `You can spend at most ${STAT_POINTS} points.`;
  if (!draft.includes(b.trait)) return "Pick one of the three trait cards you were dealt for this race.";
  if (!["Front-runner", "Stalker", "Closer"].includes(b.style)) return "Pick a running style.";
  if (!Array.isArray(b.plan) || b.plan.length !== 3 || !b.plan.every((e) => e === 1 || e === 2 || e === 3)) return "Set an effort for each third of the race.";
  if (!/^#[0-9a-fA-F]{6}$/.test(b.silk) || !/^#[0-9a-fA-F]{6}$/.test(b.trim)) return "Pick silk colours.";
  if (b.coat !== undefined && !(Number.isInteger(b.coat) && b.coat >= 0 && b.coat < COAT_COUNT)) return "Pick a coat colour.";
  return null;
}

// ---------- bot horses (fill every race up to FIELD_SIZE, never eligible for anything) ----------

const AI_NAMES = ["Clockwork Clover", "Byte Bramble", "Robo Rascal", "Silicon Sorrel", "Tin Thistle", "Circuit Cinder", "Pixel Pippin", "Gizmo Gallop", "Static Sparrow", "Data Dapple"];
const AI_SILKS: [string, string][] = [["#8d99ae", "#2b2d42"], ["#7f5539", "#ede0d4"], ["#bc6c25", "#fefae0"], ["#577590", "#f9c74f"], ["#6d597a", "#e9c46a"], ["#3a5a40", "#dad7cd"]];

/** AI horses with random builds, seeded by the race so every server draws the same ones. */
export function aiHorses(count: number, card: Card): Runner[] {
  const r = makeRng(`ai:${card.raceId}:${card.name}`);
  const names = shuffle(r, AI_NAMES);
  const silks = shuffle(r, AI_SILKS);
  const out: Runner[] = [];
  for (let i = 0; i < count; i++) {
    const stats: Stats = { grit: STAT_BASE, whimsy: STAT_BASE, spirit: STAT_BASE };
    for (let left = STAT_POINTS; left > 0; ) {
      const k = pick(r, STAT_KEYS);
      if (stats[k] >= STAT_MAX) continue;
      const add = Math.min(left, STAT_MAX - stats[k], 1 + Math.floor(r() * 10));
      stats[k] += add;
      left -= add;
    }
    const effort = () => (1 + Math.floor(r() * 3)) as Effort;
    out.push({
      name: `${names[i % names.length]} (Bot)`, silk: silks[i % silks.length][0], trim: silks[i % silks.length][1],
      coat: Math.floor(r() * COAT_COUNT), stats, trait: pick(r, TRAIT_IDS),
      style: pick(r, ["Front-runner", "Stalker", "Closer"] as Style[]), plan: [effort(), effort(), effort()],
      owner: "Bot", pacer: true, enteredAt: Number.MAX_SAFE_INTEGER - 10 + i,
    });
  }
  return out;
}

// ---------- simulation ----------

type State = {
  b: Runner;
  cards: Set<TraitId>;
  s: Stats;
  top: number;
  accel: number;
  energy: number;
  energyMax: number;
  d: number;
  v: number;
  finish: number;
  spentAnnounced: boolean;
  drafted: boolean;
  lastEffort: Effort;
  fed: boolean;
};

const goingSpeed: Record<Going, number> = { Firm: 1, Good: 0.99, Soft: 0.955, Heavy: 0.92, Snowy: 0.93 };
const goingDrain: Record<Going, number> = { Firm: 0.95, Good: 1, Soft: 1.08, Heavy: 1.16, Snowy: 1.12 };

export function simulate(card: Card, field: Runner[], opts: { record?: boolean } = {}): RaceResult {
  const dt = SIM_DT;
  const dist = card.distance;
  const tw = card.twist;
  const dark = card.weather === "Fog" || tw === "night";
  const firmish = card.going === "Firm" || card.going === "Good";

  const st: State[] = field.map((b) => {
    const s = raceStats(b);
    const cards = new Set(cardsOf(b));
    const has = (t: TraitId) => cards.has(t);
    // Spirit is top speed and stamina; Whimsy is handling and acceleration.
    let top = 16.5 + s.spirit * 0.004;
    let penalty = 1 - goingSpeed[card.going];
    if (card.weather === "Rain" && !has("umbrella")) penalty += 0.02;
    if (card.going === "Snowy" && has("skis")) penalty = 0; // skis glide over the snow
    penalty *= 1 - s.whimsy / 95;
    if (has("mudlark") && (card.going === "Soft" || card.going === "Heavy")) penalty = penalty * 0.2 - 0.01;
    top *= 1 - penalty;
    if (has("firmfooted") && firmish) top *= 1.025;
    if (has("raindancer") && card.weather === "Rain") top *= 1.04;
    if (has("nightowl") && dark) top *= 1.04;
    if (has("skis") && card.going !== "Snowy") top *= 0.97;
    if (has("umbrella")) top *= card.weather === "Rain" ? 1.02 : card.weather === "Windy" ? 0.98 : 1;
    if (has("kite")) top *= card.weather === "Windy" ? 1.04 : 0.99;
    if (has("lantern") && dark) top *= 1.03;
    if (has("shades") && card.weather === "Clear") top *= 1.01;
    if (has("shades") && card.weather === "Heatwave") top *= 1.02;
    if (has("springs")) top *= firmish ? 1.025 : card.going === "Snowy" || card.going === "Soft" || card.going === "Heavy" ? 0.97 : 1;
    if (tw === "tailwind") top *= 1.03;
    let accel = 0.3 + s.whimsy * 0.04;
    if (tw === "sprint") accel *= 1.6;
    if (has("rocket")) accel *= 1.5;
    if (has("springs") && firmish) accel *= 1.3;
    const energyMax = 70 + s.spirit * 1.0 + (has("ironlungs") ? 30 : 0);
    return { b, cards, s, top, accel, energy: energyMax, energyMax, d: 0, v: 0, finish: 0, spentAnnounced: false, drafted: false, lastEffort: b.plan[0], fed: false };
  });

  const events: RaceEvent[] = [];
  const frames: number[][] = [];
  const energy: number[][] = [];
  const say = (t: number, lane: number, kind: string, text: string) => events.push({ t: Math.round(t * 10) / 10, lane, kind, text });
  const frameEvery = Math.round(FRAME_STEP / dt);
  const snap = () => {
    frames.push(st.map((x) => Math.round(x.d * 10) / 10));
    energy.push(st.map((x) => Math.round((Math.max(0, x.energy) / x.energyMax) * 100)));
  };
  if (opts.record) snap();

  let t = 0;
  let step = 0;
  let leader = -1;
  let finished = 0;

  while (finished < st.length && t < MAX_RACE_TIME) {
    t += dt;
    step++;
    // Positions at the start of the tick, so every horse reacts to the same picture.
    const ds = st.map((x) => x.d);
    const ranked = ds.map((d, i) => ({ i, d })).sort((a, b) => b.d - a.d || field[a.i].enteredAt - field[b.i].enteredAt);
    const rankOf: number[] = [];
    ranked.forEach((x, pos) => (rankOf[x.i] = pos));

    st.forEach((x, lane) => {
      if (x.finish) return;
      const b = x.b;
      const has = (tr: TraitId) => x.cards.has(tr);
      const p = x.d / dist;
      const third = p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2;
      const effort = b.plan[third];
      if (effort !== x.lastEffort) {
        if (effort === 3) say(t, lane, "push", `${b.name} kicks on!`);
        else if (effort === 1) say(t, lane, "ease", `${b.name} eases off to save energy.`);
        x.lastEffort = effort;
      }
      let mult = EFFORT[effort].speed;
      let drain = DRAIN_PER_M * EFFORT[effort].drain;

      // Running style.
      if (b.style === "Front-runner") mult *= p < 0.4 ? 1.035 : 0.99;
      if (b.style === "Closer") mult *= p < 0.6 ? 0.975 : p > 0.75 ? 1.045 : 1;
      if (b.style === "Stalker") mult *= p > 0.3 && p < 0.8 ? 1.012 : 1;

      // Twists.
      if (tw === "shadows") {
        if (b.style === "Closer" && p > 0.7) mult *= 1.04;
        if (b.style === "Front-runner" && p > 0.6) mult *= 0.98;
      }
      if (tw === "sprint" && b.style === "Front-runner" && p < 0.3) mult *= 1.02;
      if (tw === "uphill" && third === 2) { mult *= 0.97; drain *= 1.4; }
      if (tw === "feed" && p >= 0.5 && !x.fed) {
        x.fed = true;
        x.energy = Math.min(x.energyMax, x.energy + x.energyMax * 0.25);
      }

      // Traits that depend on the race situation.
      if (has("rocket") && p < 0.15) mult *= 1.04;
      if (has("latekick") && p > 0.85) mult *= 1.05;
      if (has("pacesetter") && rankOf[lane] === 0) mult *= 1.025;
      if (has("pressure") && p > 0.8 && rankOf[lane] < 3) mult *= 1.03;
      if (has("underdog") && p > 0.6 && rankOf[lane] >= st.length / 2) mult *= 1.04;

      // Ground and weather drain.
      let gd = goingDrain[card.going];
      gd = 1 + (gd - 1) * (1 - x.s.whimsy / 110);
      if (tw === "bramble") gd *= 1.1;
      drain *= gd;
      if (card.weather === "Heatwave" && !has("shades")) drain *= 1.12;
      if (has("skis") && card.going === "Snowy") drain *= 0.9;
      if (has("umbrella") && card.weather === "Rain") drain *= 0.88;

      // Slipstream: tucked in 1 to 5 metres behind another horse. Fog and night hide the field, unless you carry a lantern.
      if ((!dark || has("lantern")) && st.length > 1) {
        const ahead = ds.some((d, j) => j !== lane && !st[j].finish && d - x.d >= 1 && d - x.d <= 5);
        if (ahead) {
          const save = has("slipstreamer") ? 0.35 : 0.15;
          drain *= 1 - save * (card.weather === "Windy" ? 1.6 : 1);
          mult *= has("slipstreamer") ? 1.015 : 1.005;
          if (!x.drafted && p > 0.1) {
            x.drafted = true;
            say(t, lane, "draft", `${b.name} tucks in to the slipstream.`);
          }
        }
      }

      // Energy.
      const frac = x.energy / x.energyMax;
      if (x.energy <= 0) {
        const gritW = tw === "bramble" ? 2 : 1;
        mult *= Math.min(0.95, 0.76 + x.s.grit * 0.0018 * gritW + (has("steady") ? 0.04 : 0));
        if (!x.spentAnnounced) {
          x.spentAnnounced = true;
          say(t, lane, "spent", `${b.name} has run out of gas!`);
        }
      } else if (frac < 0.15) {
        mult *= 1 - ((0.15 - frac) / 0.15) * (has("steady") ? 0.02 : 0.05);
      }

      const target = x.top * mult;
      if (x.v < target) x.v = Math.min(target, x.v + x.accel * dt);
      else x.v = Math.max(target, x.v - 1.5 * dt);
      const before = x.d;
      x.d += x.v * dt;
      x.energy -= drain * (x.d - before);
      if (x.d >= dist) {
        const frac2 = (dist - before) / (x.d - before);
        x.finish = t - dt + frac2 * dt;
        x.d = dist;
        finished++;
      }
    });

    if (step % 8 === 0) {
      const lead = st.map((x, i) => ({ i, d: x.d })).sort((a, b) => b.d - a.d || field[a.i].enteredAt - field[b.i].enteredAt)[0];
      const p = lead.d / dist;
      if (lead.i !== leader && p > 0.05 && p < 0.99) {
        leader = lead.i;
        say(t, lead.i, "lead", `${field[lead.i].name} takes the lead${p > 0.75 ? " in the home stretch" : ""}.`);
      }
    }
    if (opts.record && step % frameEvery === 0) snap();
  }

  st.forEach((x) => {
    if (!x.finish) x.finish = MAX_RACE_TIME + (dist - x.d) / 10;
  });
  // Dead heats go to the horse that entered first.
  const order = st.map((_, i) => i).sort((a, b) => st[a].finish - st[b].finish || field[a].enteredAt - field[b].enteredAt);
  say(st[order[0]].finish, order[0], "win", `${field[order[0]].name} wins ${card.name}!`);
  if (opts.record) {
    st.forEach((x) => (x.d = dist));
    snap();
  }
  return {
    order,
    times: st.map((x) => Math.round(x.finish * 100) / 100),
    events: events.sort((a, b) => a.t - b.t),
    frames: opts.record ? frames : undefined,
    energy: opts.record ? energy : undefined,
    duration: Math.max(...st.map((x) => x.finish)),
  };
}

export function twistInfo(id: TwistId) {
  return TWISTS[id];
}
export const traitInfo = (id: TraitId) => TRAITS[id];
export { DISTANCES, STAT_KEYS, clamp };
