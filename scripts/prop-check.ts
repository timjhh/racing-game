// Props balance check: how much time each trait or prop saves a balanced horse, per weather.
import { makeCard, simulate, Runner, Build } from "../lib/engine";
import { TRAIT_IDS, TraitId } from "../lib/data";

const base: Build = { name: "x", silk: "#000000", trim: "#ffffff", stats: { grit: 50, whimsy: 50, spirit: 50 }, trait: "steady", style: "Stalker", plan: [2, 2, 2] };
const gain: Record<string, Record<string, number[]>> = {};
for (let k = 0; k < 400; k++) {
  const card = makeCard(k, "seed" + k);
  const ref = simulate(card, [{ ...base, trait: "ironlungs", owner: "a", enteredAt: 0 } as Runner]).duration;
  for (const t of TRAIT_IDS) {
    const d = simulate(card, [{ ...base, trait: t as TraitId, owner: "a", enteredAt: 0 } as Runner]).duration;
    ((gain[card.weather] ??= {})[t] ??= []).push(ref - d);
  }
}
for (const [w, m] of Object.entries(gain)) {
  const rows = Object.entries(m).map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / v.length] as const).sort((a, b) => b[1] - a[1]);
  console.log(w, `(${m.steady.length} cards)`, rows.map(([t, g]) => `${t} ${g.toFixed(2)}`).join(", "));
}
