// Balance check: each build picks its best pace plan for the conditions (as a smart player would),
// then they race. We want different builds to win under different conditions.
import { makeCard, simulate, Runner, Build } from "../lib/engine";
import { Effort } from "../lib/data";

const archetypes: Record<string, Partial<Build>> = {
  sprinter: { stats: { speed: 75, stamina: 40, accel: 75, grit: 30, handling: 30 }, style: "Front-runner" },
  stayer: { stats: { speed: 60, stamina: 85, accel: 30, grit: 45, handling: 30 }, style: "Closer" },
  mudder: { stats: { speed: 60, stamina: 55, accel: 35, grit: 30, handling: 70 }, style: "Stalker" },
  balanced: { stats: { speed: 55, stamina: 55, accel: 50, grit: 50, handling: 40 }, style: "Stalker" },
  allspeed: { stats: { speed: 90, stamina: 60, accel: 40, grit: 30, handling: 30 }, style: "Stalker" },
  gritty: { stats: { speed: 70, stamina: 50, accel: 40, grit: 70, handling: 30 }, style: "Front-runner" },
};
const plans: [Effort, Effort, Effort][] = [];
for (const a of [1, 2, 3] as Effort[]) for (const b of [1, 2, 3] as Effort[]) for (const c of [1, 2, 3] as Effort[]) plans.push([a, b, c]);

const wins: Record<string, number> = {};
const byCond: Record<string, Record<string, number>> = {};
const planWins: Record<string, number> = {};
for (let k = 0; k < 150; k++) {
  const card = makeCard(k, "seed" + k);
  const field: Runner[] = Object.entries(archetypes).map(([n, a], i) => {
    const base = { ...(a as Build), name: n, silk: "#000000", trim: "#ffffff", trait: card.draft[0], owner: n, enteredAt: i };
    let best = plans[0], bestT = 1e9;
    for (const p of plans) {
      const t = simulate(card, [{ ...base, plan: p }]).duration;
      if (t < bestT) { bestT = t; best = p; }
    }
    return { ...base, plan: best };
  });
  const r = simulate(card, field);
  const w = field[r.order[0]];
  wins[w.name] = (wins[w.name] ?? 0) + 1;
  planWins[w.plan.join("")] = (planWins[w.plan.join("")] ?? 0) + 1;
  for (const key of [`d${card.distance}`, card.going, card.twist]) (byCond[key] ??= {})[w.name] = (byCond[key][w.name] ?? 0) + 1;
}
console.log("wins", wins);
console.log("winning plans", planWins);
console.log(byCond);
