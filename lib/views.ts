import { STAT_INFO, STAT_KEYS, STYLES, TRAITS, TWISTS, WEATHER_TEXT, EFFORT, ENTRY_FEE, MIN_FOR_PRIZES, PACKS, XP, COSMETICS, BADGES, MAX_FIELD, STAT_BASE, STAT_MAX, STAT_POINTS } from "./data";
import { Card } from "./engine";
import type { TraitId } from "./data";

export function cardView(card: Card) {
  return {
    raceId: card.raceId, name: card.name, distance: card.distance, going: card.going,
    weather: { id: card.weather, text: WEATHER_TEXT[card.weather] },
    twist: { id: card.twist, ...TWISTS[card.twist] },
  };
}

/** One player's hand of trait cards, with names and text. */
export function draftView(draft: TraitId[]) {
  return draft.map((id) => ({ id, ...TRAITS[id] }));
}
export type CardView = ReturnType<typeof cardView>;

export const rules = {
  entryFee: ENTRY_FEE, xp: XP, minForPrizes: MIN_FOR_PRIZES, maxField: MAX_FIELD,
  statBase: STAT_BASE, statMax: STAT_MAX, statPoints: STAT_POINTS,
  stats: STAT_KEYS.map((k) => ({ key: k, ...STAT_INFO[k] })),
  styles: Object.entries(STYLES).map(([name, text]) => ({ name, text })),
  efforts: Object.entries(EFFORT).map(([v, e]) => ({ value: Number(v), name: e.name })),
  packs: Object.entries(PACKS).map(([id, p]) => ({ id, ...p })),
  cosmetics: Object.entries(COSMETICS).map(([id, c]) => ({ id, ...c })),
  badges: BADGES.map(({ id, name, emoji, text }) => ({ id, name, emoji, text })),
};
