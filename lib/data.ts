// Static game content: track conditions, twists, traits and the stat budget.

export type Going = "Firm" | "Good" | "Soft" | "Heavy" | "Snowy";
export type Weather = "Clear" | "Windy" | "Rain" | "Fog" | "Heatwave" | "Snow";
export const GOINGS: Going[] = ["Firm", "Good", "Soft", "Heavy"]; // Snowy only comes with snow
export const DISTANCES = [1200, 1600, 2000, 2400] as const;

export const WEATHER_TEXT: Record<Weather, string> = {
  Clear: "No effect.",
  Windy: "Slipstreaming behind another horse saves even more energy.",
  Rain: "Slower for everyone. High Whimsy cuts the penalty.",
  Fog: "Nobody can see the field, so slipstreaming doesn't work.",
  Heatwave: "Everyone burns energy 12% faster.",
  Snow: "The track is snowed over: slow and draining for hooves. High Whimsy cuts the penalty, and skis glide right over it.",
};

export type TwistId = "calm" | "tailwind" | "shadows" | "sprint" | "bramble" | "feed" | "uphill" | "night";
export const TWISTS: Record<TwistId, { name: string; text: string }> = {
  calm: { name: "Calm Day", text: "No twist. Pure build against build." },
  tailwind: { name: "Tailwind", text: "Everyone runs 3% faster." },
  shadows: { name: "Long Shadows", text: "Closers get an extra late kick. Front-runners tire sooner." },
  sprint: { name: "Sprint Fever", text: "Acceleration is 60% stronger and early leaders get a boost." },
  bramble: { name: "Bramble Stretch", text: "The going drains 10% more energy, and grit counts double once a horse is spent." },
  feed: { name: "Feed Station", text: "Every horse gets a quarter of its energy back at halfway." },
  uphill: { name: "Uphill Finish", text: "The last third is uphill: slower, and 40% more draining." },
  night: { name: "Night Race", text: "Slipstreaming doesn't work in the dark. Night Owls run 4% faster." },
};

export type StatKey = "grit" | "whimsy" | "spirit";
export const STAT_KEYS: StatKey[] = ["grit", "whimsy", "spirit"];
export const STAT_INFO: Record<StatKey, { name: string; text: string }> = {
  grit: { name: "Grit", text: "How well it keeps going once the tank is empty." },
  whimsy: { name: "Whimsy", text: "Handling and acceleration: gets up to speed fast and copes with soft ground and rain." },
  spirit: { name: "Spirit", text: "Top speed and stamina: how fast it can run and how big its energy tank is." },
};
export const STAT_BASE = 30;
export const STAT_MAX = 90;
export const STAT_POINTS = 60; // everyone gets the same budget, so the build decides

// Builds saved before the three-stat change had five stats. Fold them into the new three.
export function normStats(s: Partial<Record<string, number>> | undefined): Record<StatKey, number> {
  const v = (k: string) => (typeof s?.[k] === "number" ? (s![k] as number) : STAT_BASE + 20);
  if (s && typeof s.whimsy === "number" && typeof s.spirit === "number") return { grit: v("grit"), whimsy: v("whimsy"), spirit: v("spirit") };
  return { grit: v("grit"), whimsy: Math.round((v("accel") + v("handling")) / 2), spirit: Math.round((v("speed") + v("stamina")) / 2) };
}

export type Effort = 1 | 2 | 3;
export const EFFORT = {
  1: { name: "Ease", speed: 0.94, drain: 0.65 },
  2: { name: "Steady", speed: 1.0, drain: 1.0 },
  3: { name: "Push", speed: 1.06, drain: 1.5 },
} as const;

export type Style = "Front-runner" | "Stalker" | "Closer";
export const STYLES: Record<Style, string> = {
  "Front-runner": "Fast early, slightly slower after 40%.",
  Stalker: "A small edge through the middle of the race.",
  Closer: "Slow early, strong over the last quarter.",
};

export type TraitId =
  | "mudlark" | "firmfooted" | "rocket" | "ironlungs" | "latekick" | "pacesetter"
  | "pressure" | "raindancer" | "nightowl" | "slipstreamer" | "steady" | "underdog"
  // props: gear the horse carries, drawn on it in the race
  | "skis" | "umbrella" | "kite" | "lantern" | "shades" | "springs" | "horseshoes" | "bedazzler" | "poster";
export type TraitCard = { name: string; text: string; prop?: true; emoji?: string };
export const TRAITS: Record<TraitId, TraitCard> = {
  mudlark: { name: "Mudlark", text: "Barely slowed by soft or heavy ground, and 1% faster on it." },
  firmfooted: { name: "Firm Footed", text: "2.5% faster on firm or good ground." },
  rocket: { name: "Rocket Start", text: "50% more acceleration and 4% faster over the first 15%." },
  ironlungs: { name: "Iron Lungs", text: "30 extra energy." },
  latekick: { name: "Late Kick", text: "5% faster over the final 15%." },
  pacesetter: { name: "Pace Setter", text: "2.5% faster while leading." },
  pressure: { name: "Big Stage", text: "3% faster while in the top three after 80%." },
  raindancer: { name: "Rain Dancer", text: "4% faster in the rain." },
  nightowl: { name: "Night Owl", text: "4% faster in fog or a night race." },
  slipstreamer: { name: "Slipstreamer", text: "Saves much more energy when tucked in behind another horse." },
  steady: { name: "Steady Eddie", text: "Loses much less speed once the tank is empty." },
  underdog: { name: "Underdog", text: "4% faster while in the back half after 60%." },
  skis: { name: "Skis", prop: true, emoji: "🎿", text: "Glides over snow: no snow penalty and 10% less energy burned. Clumsy off the snow: 3% slower." },
  umbrella: { name: "Umbrella", prop: true, emoji: "☂️", text: "Shrugs off the rain: no rain penalty, 2% faster and 12% less energy burned. Catches the wind: 2% slower when windy." },
  kite: { name: "Kite", prop: true, emoji: "🪁", text: "Pulled along by the wind: 4% faster when windy. Just drags in still air: 1% slower." },
  lantern: { name: "Lantern", prop: true, emoji: "🏮", text: "Lights the way in fog or a night race: 3% faster, and it can still slipstream." },
  shades: { name: "Shades", prop: true, emoji: "🕶️", text: "Keeps cool in a heatwave: no extra energy burn and 2% faster. 1% faster on a clear day." },
  springs: { name: "Spring Shoes", prop: true, emoji: "🦘", text: "Bouncy on firm or good ground: 30% more acceleration and 2.5% faster. Sinks on soft, heavy or snowy ground: 3% slower." },
  horseshoes: { name: "Diamond Horseshoes", prop: true, emoji: "💎", text: "Grit +20, on top of your points." },
  bedazzler: { name: "Bedazzler", prop: true, emoji: "✨", text: "Whimsy +20, on top of your points." },
  poster: { name: "Secretariat Poster", prop: true, emoji: "🖼️", text: "Spirit +20, on top of your points. Inspiring." },
};
export const PROP_BOOST = 20;
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export const PROP_IDS = TRAIT_IDS.filter((t) => TRAITS[t].prop);
export const PLAIN_TRAIT_IDS = TRAIT_IDS.filter((t) => !TRAITS[t].prop);

export const SILKS = [
  ["#e63946", "#f1faee"], ["#1d3557", "#f4a261"], ["#2a9d8f", "#e9c46a"], ["#f4a261", "#264653"],
  ["#9b5de5", "#fee440"], ["#00bbf9", "#00f5d4"], ["#ef476f", "#118ab2"], ["#ffd166", "#073b4c"],
  ["#06d6a0", "#3a0ca3"], ["#fb5607", "#ffbe0b"], ["#8338ec", "#3a86ff"], ["#ff006e", "#ffffff"],
] as const;

export const RACE_PREFIX = [
  "Juniper", "Old Mill", "Lantern", "Gravel Road", "Copperhead", "Moonwell", "Saltmarsh", "Brambleside",
  "Kingfisher", "Hollow Oak", "Stormgate", "Blue Meadow", "Cinderfield", "Fox Run", "Whistlestop", "Long Barn",
] as const;
export const RACE_SUFFIX = ["Stakes", "Cup", "Handicap", "Sprint", "Derby", "Classic", "Plate", "Trophy"] as const;

// Carrot economy. Carrots are bought (1 cent = 100 carrots), spent on race entries and cosmetics,
// and never cash out. Races award trophies, badges and progress only: carrots are never won.
export const ENTRY_FEE = 100; // one cent's worth of carrots
// Every race runs at least FIELD_SIZE horses: bot horses fill the empty spots, one fewer for each player who
// enters. Bots race for real but never win anything: a place they take just goes unclaimed.
export const FIELD_SIZE = 5;
export const MAX_FIELD = 8; // horses in one race; anyone past this waits in line for the next race
export const CARROTS_PER_CENT = 100;

// Packs a player can buy. Card and Link payments have a 50 cent minimum at Stripe; only stablecoin
// payments over MPP go down to 1 cent.
export const PACKS = {
  card: { cents: 50, carrots: 50 * CARROTS_PER_CENT, label: "5,000 carrots", pays: "Link or card" },
  crypto: { cents: 1, carrots: 1 * CARROTS_PER_CENT, label: "100 carrots", pays: "Stablecoin over MPP" },
} as const;
export type PackId = keyof typeof PACKS;

// Progress: experience for racing and placing, and levels from it.
export const XP = { race: 10, place: [50, 30, 20] as number[] };
export const levelFor = (xp: number) => Math.floor(Math.sqrt(xp / 40)) + 1;
export const xpForLevel = (lvl: number) => (lvl - 1) * (lvl - 1) * 40;

// Cosmetics, bought with carrots. "hat" sits on the jockey, "mane" recolours the horse's mane and tail,
// "cloth" adds a pattern to the saddle cloth, and "breed" changes the horse itself (the unicorn).
export type CosmeticSlot = "hat" | "mane" | "cloth" | "breed";
export const COSMETICS: Record<string, { slot: CosmeticSlot; name: string; price: number; emoji: string }> = {
  "hat-flower": { slot: "hat", name: "Daisy crown", price: 300, emoji: "🌼" },
  "hat-top": { slot: "hat", name: "Top hat", price: 800, emoji: "🎩" },
  "hat-crown": { slot: "hat", name: "Golden crown", price: 2500, emoji: "👑" },
  // Keeps its first id so anyone who already bought the horn still owns the Unicorn.
  "hat-unicorn": { slot: "breed", name: "Unicorn", price: 1200, emoji: "🦄" },
  "mane-rainbow": { slot: "mane", name: "Rainbow mane", price: 1500, emoji: "🌈" },
  "mane-gold": { slot: "mane", name: "Golden mane", price: 1000, emoji: "✨" },
  "mane-mint": { slot: "mane", name: "Mint mane", price: 400, emoji: "🍃" },
  "cloth-stars": { slot: "cloth", name: "Starry saddle cloth", price: 600, emoji: "⭐" },
  "cloth-hearts": { slot: "cloth", name: "Heart saddle cloth", price: 600, emoji: "💖" },
};
export type Look = Partial<Record<CosmeticSlot, string>>;
export function cleanLook(look: unknown, owned: string[]): Look {
  const out: Look = {};
  if (!look || typeof look !== "object") return out;
  for (const [slot, id] of Object.entries(look as Record<string, unknown>)) {
    if (typeof id !== "string") continue;
    const c = COSMETICS[id];
    if (c && c.slot === slot && owned.includes(id)) out[c.slot] = id;
  }
  return out;
}

// Badges, earned once. Each test reads the player's totals.
export type Totals = {
  races: number; wins: number; podiums: number; prizes: number;
  xp?: number; gold?: number; silver?: number; bronze?: number; rainWins?: number; longWins?: number;
  bestStreak?: number; // most races in a row finished in the top three
};
export const BADGES: { id: string; name: string; emoji: string; text: string; test: (t: Totals) => boolean }[] = [
  { id: "first-race", name: "Out of the gate", emoji: "🐴", text: "Ran your first race.", test: (t) => t.races >= 1 },
  { id: "first-podium", name: "On the podium", emoji: "🥉", text: "Finished in the top three of a race.", test: (t) => t.podiums >= 1 },
  { id: "first-win", name: "Winner's circle", emoji: "🏆", text: "Won a race.", test: (t) => t.wins >= 1 },
  { id: "regular", name: "Regular at the rail", emoji: "🎟️", text: "Ran 10 races.", test: (t) => t.races >= 10 },
  { id: "hat-trick", name: "Hat trick", emoji: "🎩", text: "Won 3 races.", test: (t) => t.wins >= 3 },
  { id: "mudlark", name: "Mudlark", emoji: "🌧️", text: "Won a race in the rain.", test: (t) => (t.rainWins ?? 0) >= 1 },
  { id: "stayer", name: "Long hauler", emoji: "🛤️", text: "Won a race over 2400m.", test: (t) => (t.longWins ?? 0) >= 1 },
  { id: "podium-10", name: "Podium regular", emoji: "🎖️", text: "Finished top three 10 times.", test: (t) => t.podiums >= 10 },
  { id: "streak-3", name: "On a roll", emoji: "🔥", text: "Finished top three in 3 races in a row.", test: (t) => (t.bestStreak ?? 0) >= 3 },
  { id: "streak-5", name: "Full saddlebags", emoji: "🧳", text: "Kept a streak going for 5 races.", test: (t) => (t.bestStreak ?? 0) >= 5 },
];
