// Static game content: track conditions, twists, traits and the stat budget.

export type Going = "Firm" | "Good" | "Soft" | "Heavy";
export type Weather = "Clear" | "Windy" | "Rain" | "Fog" | "Heatwave";
export const GOINGS: Going[] = ["Firm", "Good", "Soft", "Heavy"];
export const DISTANCES = [1200, 1600, 2000, 2400] as const;

export const WEATHER_TEXT: Record<Weather, string> = {
  Clear: "No effect.",
  Windy: "Slipstreaming behind another horse saves even more energy.",
  Rain: "Slower for everyone. High Whimsy cuts the penalty.",
  Fog: "Nobody can see the field, so slipstreaming doesn't work.",
  Heatwave: "Everyone burns energy 12% faster.",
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
  | "pressure" | "raindancer" | "nightowl" | "slipstreamer" | "steady" | "underdog";
export const TRAITS: Record<TraitId, { name: string; text: string }> = {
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
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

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

// Contest economics, in play chips. Prizes are fixed before entries open and never depend on how many enter.
export const ENTRY_FEE = 100;
export const PRIZES = [400, 200, 100];
export const MIN_FOR_PRIZES = 3; // fewer real entrants -> exhibition run with house pacers, fees refunded
export const MAX_FIELD = 12;
