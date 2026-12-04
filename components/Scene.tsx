"use client";
// The racecourse: a side-on storybook scene with a camera that follows the leaders,
// weather and ground that match the race card, a starting gate lobby and a winners' podium.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import HorseArt from "./HorseArt";
import { CardView, GameState, RaceData, fmtClock, fmtTime, ordinal } from "./types";
import { useRaceSound } from "./sound";

const VIEW_M = 95; // metres of track visible at once

const GROUND: Record<string, [string, string]> = {
  Snowy: ["#f4f8fc", "#dde8f2"],
  Firm: ["#8fd16a", "#79bf55"],
  Good: ["#7cc35b", "#68ad4a"],
  Soft: ["#8fa24a", "#7a8a3d"],
  Heavy: ["#8a6a42", "#735634"],
};

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function Sky({ card, camPx }: { card: CardView; camPx: number }) {
  const night = card.twist.id === "night";
  const w = card.weather.id;
  return (
    <>
      <div className={`sky ${night ? "night" : ""} w-${w.toLowerCase()}`} />
      {night ? <div className="moon" /> : w !== "Rain" && w !== "Fog" && w !== "Snow" && <div className={`sun ${w === "Heatwave" ? "hot" : ""}`} />}
      {night && <div className="stars" />}
      <div className="clouds" style={{ backgroundPositionX: -camPx * 0.08 }} />
      <div className="hills far" style={{ backgroundPositionX: -camPx * 0.15 }} />
      <div className="hills near" style={{ backgroundPositionX: -camPx * 0.35 }} />
      <div className="crowd" style={{ backgroundPositionX: -camPx * 0.6 }} />
      <div className="bunting" style={{ backgroundPositionX: -camPx * 0.6 }} />
    </>
  );
}

// Where raindrops land on the track: [left %, bottom %, delay s]. Fixed so every frame looks the same.
const SPLASHES: [number, number, number][] = [[45.5, 21.5, 0.83], [46.8, 19.8, 0.53], [20.4, 19.9, 0.57], [77.5, 6.1, 0.27], [11.5, 29.7, 0.62], [6.9, 35.4, 0.87], [64.5, 23.3, 0.14], [4.4, 20.4, 0.05], [20.9, 11.0, 0.03], [46.6, 17.5, 0.76], [51.8, 24.1, 0.45], [65.3, 18.1, 0.25], [96.8, 35.9, 0.76], [69.5, 13.4, 0.21], [30.2, 5.3, 0.69], [40.6, 30.9, 0.35]];

function WeatherFx({ card }: { card: CardView }) {
  const w = card.weather.id;
  return (
    <>
      {w === "Rain" && (
        <div className="fx rain">
          <div className="rain-sheen" />
          <div className="rain-layer far" />
          {SPLASHES.map(([x, y, d], i) => <span key={i} className="splash" style={{ left: `${x}%`, bottom: `${y}%`, animationDelay: `${d}s` }} />)}
          <div className="rain-layer mid" />
          <div className="rain-layer near" />
        </div>
      )}
      {w === "Fog" && <div className="fx fog" />}
      {w === "Snow" && (
        <div className="fx snow">
          <div className="snow-layer far" />
          <div className="snow-layer near" />
        </div>
      )}
      {w === "Heatwave" && <div className="fx heat" />}
      {w === "Windy" && (
        <div className="fx wind">
          {Array.from({ length: 7 }).map((_, i) => <span key={i} style={{ top: `${8 + i * 11}%`, animationDelay: `${i * 0.7}s` }}>🍃</span>)}
        </div>
      )}
      {card.twist.id === "night" && <div className="fx dusk" />}
    </>
  );
}

function Signboard({ card, label }: { card: CardView; label: string }) {
  return (
    <div className="signboard">
      <div className="sign-title">{card.name}</div>
      <div className="sign-sub">{label}</div>
      <div className="sign-tags">
        <span>{card.distance}m</span><span>{card.going}</span><span>{card.weather.id}</span><span className="tw">✨ {card.twist.name}</span>
      </div>
    </div>
  );
}

export default function Scene({ state, offset, sound }: { state: GameState; offset: number; sound: boolean }) {
  const live = state.live;
  const [race, setRace] = useState<RaceData | null>(null);
  const [now, setNow] = useState(Date.now() / 1000 + offset);
  const [ref, width] = useWidth();

  useEffect(() => {
    if (!live || race?.raceId === live.raceId) return;
    let cancelled = false;
    fetch(`/api/race/${live.raceId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && d && setRace(d));
    return () => {
      cancelled = true;
    };
  }, [live, race?.raceId]);

  // The shown clock runs at real speed and eases toward the server clock, so a corrected
  // offset never makes the horses jump.
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  useEffect(() => {
    let id = 0;
    let shown = Date.now() / 1000 + offsetRef.current;
    let last = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(0.25, Math.max(0, (ts - last) / 1000));
      last = ts;
      const target = Date.now() / 1000 + offsetRef.current;
      shown += dt;
      const err = target - shown;
      shown = Math.abs(err) > 2 ? target : shown + err * Math.min(1, dt * 1.5);
      setNow(shown);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  const t = live ? now - live.postTime : 0;
  const view = useMemo(() => {
    if (!live || !race || race.empty || race.raceId !== live.raceId) return null;
    const fr = race.frames;
    const last = fr.length - 1;
    const i = Math.max(0, Math.min(last, t / race.frameStep));
    const a = Math.floor(i), b = Math.min(last, a + 1), f = i - a;
    const a0 = Math.max(0, a - 1), b1 = Math.min(last, b + 1);
    // Cubic (Catmull-Rom) curve through the frames: position and speed both change smoothly.
    const dist = fr[a].map((p1, k) => {
      const p0 = fr[a0][k], p2 = fr[b][k], p3 = fr[b1][k];
      const m1 = (p2 - p0) / (b - a0 || 1), m2 = (p3 - p1) / (b1 - a || 1);
      const f2 = f * f, f3 = f2 * f;
      const d = (2 * f3 - 3 * f2 + 1) * p1 + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2 + (f3 - f2) * m2;
      return Math.max(Math.min(p1, p2), Math.min(Math.max(p1, p2), d));
    });
    const energy = race.energy[a];
    const done = race.times.map((ft) => t >= ft);
    const standings = dist
      .map((d, lane) => ({ lane, d, done: done[lane], time: race.times[lane] }))
      .sort((x, y) => (x.done && y.done ? x.time - y.time : x.done ? -1 : y.done ? 1 : y.d - x.d));
    const lead = Math.max(...dist);
    const cam = Math.max(-12, Math.min(lead - VIEW_M * 0.68, race.card.distance - VIEW_M * 0.75));
    const events = race.events.filter((e) => e.t <= t);
    return { dist, energy, done, standings, cam, events, over: t > race.duration + 0.5, lead };
  }, [race, t, live]);

  useRaceSound(sound, live && view ? { t, over: view.over, progress: view.lead / race!.card.distance } : null);

  const pxPerM = width / VIEW_M;

  // ---------------- lobby: horses waiting at the gate ----------------
  if (!live) {
    const lobby = state.lobby;
    const waiting = !lobby || lobby.postTime === null;
    const until = lobby?.postTime != null ? lobby.postTime - now : 0;
    const card = lobby?.card ?? state.last.card;
    const entrants = lobby?.entrants ?? [];
    return (
      <div className="scene-wrap">
        <div className="scene" ref={ref} style={{ ["--g1" as string]: GROUND[card.going][0], ["--g2" as string]: GROUND[card.going][1] }}>
          <Sky card={card} camPx={0} />
          <div className="ground"><div className="rail" /></div>
          <div className="gate">{Array.from({ length: 6 }).map((_, i) => <span key={i} />)}</div>
          <div className="paddock">
            {entrants.length === 0 ? (
              <div className="empty-gate">
                <div className="cat">🐈</div>
                <div>The gate is empty. Pony up and be first in!</div>
              </div>
            ) : (
              entrants.filter((e) => !e.line).slice(0, 12).map((e, i) => (
                <div key={i} className={`waiting ${e.you ? "you" : ""}`} style={{ left: `${4 + (i % 6) * 15}%`, bottom: `${i < 6 ? 6 : 26}%`, zIndex: i < 6 ? 3 : 2, animationDelay: `${i * 0.37}s` }}>
                  <HorseArt silk={e.silk} trim={e.trim} coat={e.coat} look={e.look} name={e.name} size={i < 6 ? 96 : 82} you={e.you} />
                  <div className="nameplate">{e.name}<small>{e.owner}</small></div>
                </div>
              ))
            )}
          </div>
          <WeatherFx card={card} />
          <Signboard card={card} label={waiting ? "The clock starts when the first horse enters" : lobby!.open ? `Gates open in ${fmtClock(until)}` : `Entries locked · off in ${fmtClock(until)}`} />
          <div className={`countdown-bubble ${waiting ? "waiting" : ""}`}>{waiting ? "⏸" : fmtClock(until)}</div>
        </div>
        <LastResult state={state} />
      </div>
    );
  }

  // ---------------- live race ----------------
  const card = live.card;
  const n = race?.runners?.length ?? 0;
  const camPx = (view?.cam ?? -12) * pxPerM;
  const markers: number[] = [];
  if (view && race) for (let m = 100; m < race.card.distance; m += 100) if (m > view.cam - 5 && m < view.cam + VIEW_M + 5) markers.push(m);
  const latest = view?.events.slice(-1)[0];

  return (
    <div className="scene-wrap">
      <div className="scene live" ref={ref} style={{ ["--g1" as string]: GROUND[card.going][0], ["--g2" as string]: GROUND[card.going][1] }}>
        <Sky card={card} camPx={camPx} />
        <div className="ground" style={{ backgroundPositionX: -camPx }}>
          <div className="rail" style={{ backgroundPositionX: -camPx }} />
        </div>
        {view && race && (
          <>
            {markers.map((m) => (
              <div key={m} className="marker" style={{ left: (m - view.cam) * pxPerM }}>
                <span>{race.card.distance - m}m</span>
              </div>
            ))}
            <div className="finish-post" style={{ left: (race.card.distance - view.cam) * pxPerM }}><span>FINISH</span></div>
            {view.cam < 6 && <div className="gate open" style={{ left: (0 - view.cam) * pxPerM - 30 }}>{Array.from({ length: 6 }).map((_, i) => <span key={i} />)}</div>}
            <div className="lanes">
              {race.runners.map((rn, lane) => {
                const x = (view.dist[lane] - view.cam) * pxPerM;
                const behind = x < -20;
                const depth = n > 1 ? lane / (n - 1) : 0.5; // 0 = far lane, 1 = near lane
                const size = 64 + depth * 30;
                const finishedLong = view.done[lane] && t > race.times[lane] + 1;
                // Once the first horse is home, stragglers still off the left of the screen just aren't drawn.
                if (behind && view.done.some(Boolean)) return null;
                return (
                  <div
                    key={lane}
                    className={`runner ${rn.you ? "you" : ""} ${behind ? "behind" : ""}`}
                    style={{ left: 0, transform: `translate3d(${(behind ? 4 : x - size * 0.85).toFixed(2)}px, 0, 0)`, bottom: `${6 + (1 - depth) * 34}%`, zIndex: 10 + lane }}
                  >
                    <HorseArt silk={rn.silk} trim={rn.trim} coat={rn.coat} look={rn.look} name={rn.name} size={size} running={!finishedLong} you={rn.you} tired={!view.done[lane] && view.energy[lane] === 0} prop={rn.prop ?? undefined} props={rn.props} snow={race.card.going === "Snowy"} />
                    <div className="tag">{behind && <b>◀ {Math.round(view.cam - view.dist[lane])}m </b>}{rn.name}</div>
                  </div>
                );
              })}
            </div>
            <div className="minimap">
              <div className="mm-track" />
              {race.runners.map((rn, lane) => (
                <span key={lane} className={`mm-dot ${rn.you ? "you" : ""}`} style={{ left: `${(view.dist[lane] / race.card.distance) * 100}%`, background: rn.silk, borderColor: rn.trim }} />
              ))}
              <span className="mm-flag">🏁</span>
            </div>
          </>
        )}
        <WeatherFx card={card} />
        {race?.empty && <div className="empty-gate center"><div className="cat">🐈</div><div>No runners this time. The cat has the track to itself.</div></div>}
        {latest && !view?.over && <div className="announcer" key={latest.t + latest.text}><span>📣</span> {latest.text}</div>}
        <div className="race-clock">{view?.over ? "Official" : fmtTime(Math.max(0, t))}</div>
        {view?.over && race && <Podium race={race} />}
      </div>
      {view && race && <LiveBoard race={race} view={view} />}
    </div>
  );
}

function Podium({ race }: { race: RaceData }) {
  const top = race.order.slice(0, 3);
  const place = [1, 0, 2]; // draw 2nd, 1st, 3rd
  return (
    <div className="podium-wrap">
      <div className="confetti">{Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.25}s`, background: ["#ff6b6b", "#ffc94d", "#6bcBff", "#8be28b", "#c18cff"][i % 5] }} />)}</div>
      <div className="podium">
        {place.map((p) => {
          const lane = top[p];
          if (lane === undefined) return null;
          const rn = race.runners[lane];
          return (
            <div key={p} className={`step s${p + 1}`}>
              <HorseArt silk={rn.silk} trim={rn.trim} coat={rn.coat} look={rn.look} name={rn.name} size={p === 0 ? 110 : 88} you={rn.you} prop={rn.prop ?? undefined} props={rn.props} />
              <div className="block"><b>{ordinal(p + 1)}</b><span>{rn.name}</span><small>{rn.pacer ? "Bot" : rn.owner} · {fmtTime(race.times[lane])}</small></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type View = { dist: number[]; energy: number[]; done: boolean[]; standings: { lane: number; d: number; done: boolean; time: number }[]; events: RaceData["events"]; over: boolean };

function LiveBoard({ race, view }: { race: RaceData; view: View }) {
  return (
    <div className="liveboard">
      <ol className="standings">
        {view.standings.map((s, i) => {
          const rn = race.runners[s.lane];
          return (
            <li key={s.lane} className={rn.you ? "you" : ""}>
              <span className="pos">{i + 1}</span>
              <span className="silk" style={{ background: `linear-gradient(135deg, ${rn.silk} 0 55%, ${rn.trim} 55% 100%)` }} />
              <span className="hname" title={`${rn.owner} · ${rn.style} · ${rn.trait} · ${rn.plan.join("/")}`}>{rn.name}{(rn.cards ?? 1) > 1 ? ` 🔥${rn.cards}` : ""}</span>
              {s.done ? <span className="time">{fmtTime(s.time)}</span> : (
                <span className="energy" title="Energy left"><span style={{ width: `${view.energy[s.lane]}%` }} className={view.energy[s.lane] < 15 ? "low" : ""} /></span>
              )}
            </li>
          );
        })}
      </ol>
      <ul className="commentary">
        {view.events.slice(-6).reverse().map((e, i) => <li key={`${e.t}-${i}`} className={e.kind}>{e.text}</li>)}
      </ul>
      {view.over && (
        <details className="builds">
          <summary>Peek at every horse&apos;s build</summary>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Horse</th><th>Owner</th><th>Grit</th><th>Whimsy</th><th>Spirit</th><th>Trait</th><th>Style</th><th>Plan</th></tr></thead>
              <tbody>
                {race.order.map((lane) => {
                  const rn = race.runners[lane];
                  return (
                    <tr key={lane}><td>{rn.name}</td><td>{rn.pacer ? "Bot" : rn.owner}</td>
                      <td>{rn.stats.grit}</td><td>{rn.stats.whimsy}</td><td>{rn.stats.spirit}</td>
                      <td>{rn.trait}</td><td>{rn.style}</td><td>{rn.plan.join(" / ")}</td></tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function LastResult({ state }: { state: GameState }) {
  const last = state.last;
  if (!last.order.length) return null;
  return (
    <div className="last-result">
      <span className="lr-label">Last race · {last.card.name}{last.exhibition ? " (exhibition)" : ""}</span>
      {last.order.slice(0, 3).map((o, i) => (
        <span key={i} className={`lr-item ${o.you ? "you" : ""}`}>
          {["🥇", "🥈", "🥉"][i]} <b>{o.name}</b> <small>{o.pacer ? "Bot" : o.owner}</small>
        </span>
      ))}
    </div>
  );
}
