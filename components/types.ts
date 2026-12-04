// Shapes of the API responses the client uses.
export type TraitCard = { id: string; name: string; text: string; prop?: true; emoji?: string };
export type CardView = {
  raceId: number;
  name: string;
  distance: number;
  going: string;
  weather: { id: string; text: string };
  twist: { id: string; name: string; text: string };
};
export type Look = { hat?: string; mane?: string; cloth?: string; breed?: string };
export type Stats = { grit: number; whimsy: number; spirit: number };
export type BuildIn = {
  name: string; silk: string; trim: string; coat?: number; stats: Stats; trait: string;
  style: "Front-runner" | "Stalker" | "Closer"; plan: [1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3];
};
export type Rules = {
  entryFee: number; xp: { race: number; place: number[] }; fieldSize: number; maxField: number;
  statBase: number; statMax: number; statPoints: number;
  stats: { key: keyof Stats; name: string; text: string }[];
  styles: { name: string; text: string }[];
  efforts: { value: number; name: string }[];
  packs: { id: "card" | "crypto"; cents: number; carrots: number; label: string; pays: string }[];
  cosmetics: { id: string; slot: "hat" | "mane" | "cloth" | "breed"; name: string; price: number; emoji: string }[];
  badges: { id: string; name: string; emoji: string; text: string }[];
};
export type GameState = {
  now: number;
  config: { lobbyTime: number; raceWindow: number; entryLock: number; sharedStore: boolean };
  rules: Rules;
  live: { raceId: number; postTime: number; card: CardView } | null;
  lobby: {
    raceId: number; postTime: number | null; closesAt: number | null; open: boolean; card: CardView; myDraft: TraitCard[];
    entrants: { name: string; owner: string; silk: string; trim: string; coat?: number; look?: Look; you: boolean; bot?: boolean; line?: number }[];
    host: { owner: string; name: string; you: boolean } | null;
    myEntry: (BuildIn & { look?: Look; carried?: string[]; line?: number }) | null;
  } | null;
  nextPost: number | null;
  last: {
    raceId: number; card: CardView; exhibition: boolean;
    order: { name: string; owner: string; silk: string; trim: string; coat?: number; look?: Look; pacer: boolean; time: number; you: boolean }[];
  };
  payments: { card: boolean; publishableKey?: string | null; crypto: boolean; cryptoNetwork: "stripe-live" | "stripe-sandbox" | "testnet" | null; testMode: boolean; google: boolean };
  player: {
    nickname: string; balance: number;
    history: {
      raceId: number; horse: string; status: string; place?: number; field?: number; prize?: number; exhibition?: boolean;
      fee?: number; trophy?: "gold" | "silver" | "bronze"; xp?: number;
    }[];
    totals: { races: number; wins: number; podiums: number; prizes: number; xp?: number; gold?: number; silver?: number; bronze?: number; bestStreak?: number };
    lastBuild: BuildIn | null;
    signupCarrots: number; owned: string[]; look: Look; badges: { id: string; at: number }[];
    xp: number; level: number; levelFloor: number; levelNext: number;
    streak: { races: number; cards: TraitCard[] } | null;
    payId: string | null;
    agents: { id: string; name: string; at: number }[];
    google: { name: string | null; email: string | null } | null;
  };
  leaderboard: { nickname: string; xp: number; wins: number }[];
};
export type RaceData = {
  raceId: number; postTime: number; raceWindow: number; frameStep: number; exhibition: boolean; card: CardView;
  empty?: boolean;
  runners: { name: string; owner: string; silk: string; trim: string; coat?: number; look?: Look; pacer: boolean; you: boolean; stats: Stats; trait: string; cards?: number; prop: string | null; props?: string[]; style: string; plan: string[] }[];
  frames: number[][]; energy: number[][];
  events: { t: number; lane: number; kind: string; text: string }[];
  order: number[]; times: number[]; duration: number;
};
export type ChatMessage = { id: number; nickname: string; text: string; at: number; kind: "user" | "system" };

export const fmtClock = (secs: number) => {
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const fmtTime = (secs: number) => `${Math.floor(secs / 60)}:${(secs % 60).toFixed(2).padStart(5, "0")}`;
export const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4] ?? "th"}`;
