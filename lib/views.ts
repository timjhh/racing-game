import { STAT_INFO, STAT_KEYS, STYLES, TRAITS, TWISTS, WEATHER_TEXT, EFFORT, ENTRY_FEE, PRIZES, MIN_FOR_PRIZES, MAX_FIELD, STAT_BASE, STAT_MAX, STAT_POINTS } from "./data";
import { Card } from "./engine";

export function cardView(card: Card) {
  return {
    raceId: card.raceId, name: card.name, distance: card.distance, going: card.going,
    weather: { id: card.weather, text: WEATHER_TEXT[card.weather] },
    twist: { id: card.twist, ...TWISTS[card.twist] },
    draft: card.draft.map((id) => ({ id, ...TRAITS[id] })),
  };
}
export type CardView = ReturnType<typeof cardView>;

export const rules = {
  entryFee: ENTRY_FEE, prizes: PRIZES, minForPrizes: MIN_FOR_PRIZES, maxField: MAX_FIELD,
  statBase: STAT_BASE, statMax: STAT_MAX, statPoints: STAT_POINTS,
  stats: STAT_KEYS.map((k) => ({ key: k, ...STAT_INFO[k] })),
  styles: Object.entries(STYLES).map(([name, text]) => ({ name, text })),
  efforts: Object.entries(EFFORT).map(([v, e]) => ({ value: Number(v), name: e.name })),
};
