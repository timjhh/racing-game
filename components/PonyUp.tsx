"use client";
import { useEffect, useMemo, useState } from "react";
import { simulate, Card as EngineCard, Runner, MAX_CARDS } from "@/lib/engine";
import { SILKS } from "@/lib/data";
import { BuildIn, GameState, Stats, fmtClock, fmtTime } from "./types";
import { Silk } from "./Silk";
import HorseArt, { COATS } from "./HorseArt";
import SignupDialog from "./SignupDialog";

const EFFORT_NAMES = { 1: "Ease", 2: "Steady", 3: "Push" } as const;

function defaultBuild(state: GameState): BuildIn {
  const lb = state.player.lastBuild;
  const draft = state.lobby!.myDraft;
  const base = state.rules.statBase;
  return {
    name: lb?.name ?? "",
    silk: lb?.silk ?? SILKS[0][0],
    trim: lb?.trim ?? SILKS[0][1],
    coat: lb?.coat ?? 0,
    stats: lb?.stats && typeof lb.stats.whimsy === "number" && typeof lb.stats.spirit === "number" ? lb.stats : { grit: base + 20, whimsy: base + 20, spirit: base + 20 },
    trait: lb && draft.some((d) => d.id === lb.trait) ? lb.trait : draft[0].id,
    style: lb?.style ?? "Stalker",
    plan: lb?.plan ?? [2, 2, 2],
  };
}

export default function PonyUp({ state, offset, refresh }: { state: GameState; offset: number; refresh: () => void }) {
  const lobby = state.lobby!;
  const rules = state.rules;
  const entered = !!lobby.myEntry;
  const [build, setBuild] = useState<BuildIn>(() => lobby.myEntry ?? defaultBuild(state));
  // The horse editor is its own tab, closed at first. Players with a horse from last time can enter it as is.
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [askSignup, setAskSignup] = useState(false);
  const broke = !entered && state.player.balance < rules.entryFee;
  // Cards the horse keeps from a streak of top-three finishes. The pick this race is added on top.
  const streak = state.player.streak;
  const carried = streak?.cards ?? [];
  const pick = lobby.myDraft.find((d) => d.id === build.trait);
  const allCards = [...carried, ...(pick ? [pick] : [])];
  const heldProps = allCards.filter((d) => d.prop).map((d) => d.id);
  const [now, setNow] = useState(Date.now() / 1000 + offset);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000 + offset), 500);
    return () => clearInterval(id);
  }, [offset]);

  // A new race card means the trait offer changed.
  useEffect(() => {
    setBuild((b) => (lobby.myDraft.some((d) => d.id === b.trait) ? b : { ...b, trait: lobby.myDraft[0].id }));
    setOpen(false);
  }, [lobby.raceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const spent = Object.values(build.stats).reduce((s, v) => s + v - rules.statBase, 0);
  const left = rules.statPoints - spent;

  const setStat = (k: keyof Stats, v: number) => {
    setBuild((b) => {
      const others = Object.entries(b.stats).filter(([kk]) => kk !== k).reduce((s, [, x]) => s + x - rules.statBase, 0);
      const max = Math.min(rules.statMax, rules.statBase + rules.statPoints - others);
      return { ...b, stats: { ...b.stats, [k]: Math.max(rules.statBase, Math.min(max, Math.round(v))) } };
    });
  };

  // Practice gallop: run this build alone on today's conditions, right in the browser.
  const gallop = useMemo(() => {
    const c = lobby.card;
    const card: EngineCard = {
      raceId: c.raceId, name: c.name, distance: c.distance, going: c.going as EngineCard["going"],
      weather: c.weather.id as EngineCard["weather"], twist: c.twist.id as EngineCard["twist"],
    };
    const runner = { ...build, carried: carried.map((d) => d.id), owner: "you", enteredAt: 0 } as unknown as Runner;
    const res = simulate(card, [runner], { record: true });
    const spentEv = res.events.find((e) => e.kind === "spent");
    let spentAt: number | null = null;
    if (spentEv && res.frames) spentAt = res.frames[Math.min(res.frames.length - 1, Math.round(spentEv.t / 0.5))][0];
    return { time: res.duration, spentAt };
  }, [build, lobby.card, carried]);

  async function submit() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/enter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ raceId: lobby.raceId, build }) });
    const d = await r.json();
    setBusy(false);
    if (!d.ok) {
      setMsg(d.error);
      // A quick entry that needs a fix (a name, too many points) opens the editor.
      setOpen(true);
      return;
    }
    setOpen(false);
    // The lobby already shows the horse, so a fresh entry needs no extra note.
    setMsg(entered ? "Entry updated." : null);
    refresh();
  }
  async function withdraw() {
    setBusy(true);
    const r = await fetch(`/api/enter?raceId=${lobby.raceId}`, { method: "DELETE" });
    const d = await r.json();
    setBusy(false);
    setMsg(d.ok ? "Withdrawn and refunded." : d.error);
    refresh();
  }

  async function startRace() {
    setBusy(true);
    const r = await fetch("/api/lobby/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raceId: lobby.raceId }) });
    const d = await r.json().catch(() => ({ ok: false, error: "Couldn't start the race." }));
    setBusy(false);
    setMsg(d.ok ? "🚩 You started the race. The gates open in a few seconds." : d.error);
    refresh();
  }

  // The builder is its own box further down, so opening it also brings it into view.
  function openBox() {
    setOpen(true);
    setTimeout(() => document.getElementById("ponyup")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  const closesIn = (lobby.closesAt ?? now) - now;
  const c = lobby.card;
  const realCount = lobby.entrants.filter((e) => !e.bot && !e.line).length;
  const inLine = lobby.entrants.filter((e) => e.line).length;
  // A full race still takes entries: they wait in line and run in the next race.
  const full = !entered && realCount >= rules.maxField;
  const myLine = lobby.myEntry?.line ?? 0;
  const botCount = lobby.entrants.length - realCount;
  const named = build.name.trim().length >= 2;
  const canEnter = left >= 0 && named;

  return (
    <>
    <div className="panel ponyup">
      <div className="race-card">
        <div>
          <div className="eyebrow">Race #{lobby.raceId % 10000} · {lobby.postTime === null ? "clock starts when the first horse enters" : `gates in ${fmtClock(lobby.postTime - now)}`}</div>
          <h2>{c.name}</h2>
        </div>
        <div className="conditions">
          <span className="chip">{c.distance}m</span>
          <span className="chip" title="Soft and heavy ground slow horses down and drain more energy. Whimsy helps.">{c.going} going</span>
          <span className="chip" title={c.weather.text}>{c.weather.id}</span>
          <span className="chip twist" title={c.twist.text}>{c.twist.name}</span>
        </div>
        <p className="muted small">{c.twist.text} {c.weather.text !== "No effect." ? c.weather.text : ""}</p>
        <div className="prizes">
          <span>Entry <b>{rules.entryFee}</b> 🥕</span>
          <span>🥇 +{rules.xp.place[0]} xp</span><span>🥈 +{rules.xp.place[1]} xp</span><span>🥉 +{rules.xp.place[2]} xp</span>
          <span className="muted small">Top three win trophies and keep their streak going. Bots fill every race to {rules.fieldSize} horses and never win anything.</span>
        </div>
      </div>

      <div className="lobby">
        <div className="eyebrow">Lobby · {realCount} {realCount === 1 ? "player" : "players"}{botCount ? ` + ${botCount} bot${botCount === 1 ? "" : "s"}` : ""} · up to {rules.maxField}{inLine ? ` · ${inLine} in line for the next race` : ""}</div>
        {realCount === 0 ? <p className="muted">Nobody here yet. Pony up and be first.</p> : (
          <ul className="entrants">
            {lobby.entrants.map((e, i) => (
              <li key={i} className={`${e.you ? "you" : ""} ${e.bot ? "bot" : ""}`}><Silk silk={e.silk} trim={e.trim} /> <b>{e.name}</b> <span className="muted">{e.bot ? "steps aside when a player enters" : e.line ? `${e.owner} · #${e.line} in line for the next race` : e.owner}</span></li>
            ))}
          </ul>
        )}
        {lobby.host && lobby.open && (
          <div className="host">
            {lobby.host.you ? (
              <>
                <p>👑 You&apos;re the host. Start whenever everyone&apos;s ready, or the clock starts it for you.</p>
                <button className="primary" disabled={busy} onClick={startRace}>Start the race</button>
              </>
            ) : (
              <p className="muted small">👑 {lobby.host.owner} is the host and can start the race early. If they leave, the next player in line takes over.</p>
            )}
          </div>
        )}
        <p className="muted small">Builds stay secret until the gates open.</p>
      </div>

      {!lobby.open ? (
        <div className="notice">Entries are closed. The gates open in {fmtClock(Math.max(0, (lobby.postTime ?? now) - now))}.</div>
      ) : (
        <>
        {entered ? (
          <div className="entered">
            {myLine ? (
              <p>🎟️ <b>{lobby.myEntry!.name}</b> is #{myLine} in line. This race is full, so it runs in the next one, and your entry carries over.</p>
            ) : (
              <p>✅ <b>{lobby.myEntry!.name}</b> is in the lobby. {lobby.closesAt === null ? "The clock is starting." : `Entries lock in ${fmtClock(closesIn)}.`}</p>
            )}
            <div className="row">
              <button onClick={openBox}>Change build</button>
              <button className="ghost" disabled={busy} onClick={withdraw}>Withdraw and refund</button>
            </div>
          </div>
        ) : (
          <div className="entered quick">
            {broke ? (
              <button className="primary" onClick={() => setAskSignup(true)}>🥕 Out of carrots: get more</button>
            ) : canEnter ? (
              <>
                <button className="primary" disabled={busy} onClick={submit}>🥕 {full ? "Get in line with" : "Enter"} {build.name.trim()} for {rules.entryFee} carrots</button>
                <span className="muted small">{full ? "This race is full, so your horse runs in the next one." : "Same build as last time. Change it in the Pony up box below."}</span>
              </>
            ) : (
              <>
                <button className="primary" onClick={openBox}>🐴 Pony up</button>
                <span className="muted small">Name your horse and pick its build, then enter.</span>
              </>
            )}
          </div>
        )}
        </>
      )}
      {msg && (!open || !lobby.open) && <div className="notice">{msg}</div>}
      {askSignup && <SignupDialog state={state} reason="carrots" onClose={() => setAskSignup(false)} />}
    </div>

    {lobby.open && (
        <details className="panel ponytab" id="ponyup" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>🐴 Pony up</summary>
        <div className="builder">
          <div className="preview">
            <div className="preview-stage">
              <HorseArt silk={build.silk} trim={build.trim} coat={build.coat ?? 0} look={state.player.look} name={build.name || "Your horse"} size={170} props={heldProps} running={heldProps.length > 0} />
            </div>
            <div className="preview-name">{build.name.trim() || "Unnamed foal"}</div>
            <div className="preview-sub">{build.style} · {allCards.map((d) => d.name).join(" + ")} · {build.plan.map((p) => EFFORT_NAMES[p]).join(" → ")}</div>
          </div>
          <label className="field">
            <span>Horse name</span>
            <input value={build.name} maxLength={24} placeholder="Name your horse" onChange={(e) => setBuild({ ...build, name: e.target.value })} />
          </label>
          <div className="field">
            <span>Coat</span>
            <div className="swatches">
              {COATS.map((c, i) => (
                <button key={c.name} className={`swatch ${(build.coat ?? 0) === i ? "on" : ""}`} onClick={() => setBuild({ ...build, coat: i })} aria-label={`Coat ${c.name}`} title={c.name}>
                  <span className="coat-dot" style={{ background: c.body, borderColor: c.dark }} />
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Silks</span>
            <div className="swatches">
              {SILKS.map(([s, t]) => (
                <button key={s} className={`swatch ${build.silk === s ? "on" : ""}`} onClick={() => setBuild({ ...build, silk: s, trim: t })} aria-label={`Silks ${s}`}>
                  <Silk silk={s} trim={t} />
                </button>
              ))}
            </div>
          </div>

          <div className="stats">
            <div className="stats-head"><span>Stats</span><span className={left < 0 ? "bad" : left === 0 ? "good" : ""}>{left} points left</span></div>
            {rules.stats.map((s) => (
              <label key={s.key} className="stat">
                <span className="stat-name" title={s.text}>{s.name}</span>
                <input type="range" min={rules.statBase} max={rules.statMax} value={build.stats[s.key]} onChange={(e) => setStat(s.key, Number(e.target.value))} />
                <span className="stat-val">{build.stats[s.key]}</span>
                <span className="muted small stat-help">{s.text}</span>
              </label>
            ))}
          </div>

          {streak && carried.length > 0 && (
            <div className="field streak">
              <span>🔥 {streak.races}-race streak: your horse keeps these cards</span>
              <div className="cards carried">
                {carried.map((d) => (
                  <div key={d.id} className={`tcard kept ${d.prop ? "prop" : ""}`}>
                    {d.prop && <em className="prop-tag">{d.emoji} Prop</em>}
                    <b>{d.name}</b><span>{d.text}</span>
                  </div>
                ))}
              </div>
              <span className="muted small">
                Finish top three and it keeps them all, plus the card you pick below. Fourth or worse and they go back in the deck.
                {carried.length >= MAX_CARDS - 1 ? ` Your horse is carrying all it can, so ${carried[0].name} drops off if the streak goes on.` : ""}
              </span>
            </div>
          )}
          <div className="field">
            <span>{carried.length ? "Add a card (your own hand for this race: two traits and a prop)" : "Trait card (your own hand for this race: two traits and a prop your horse carries)"}</span>
            <div className="cards">
              {lobby.myDraft.map((d) => (
                <button key={d.id} className={`tcard ${d.prop ? "prop" : ""} ${build.trait === d.id ? "on" : ""}`} onClick={() => setBuild({ ...build, trait: d.id })}>
                  {d.prop && <em className="prop-tag">{d.emoji} Prop</em>}
                  <b>{d.name}</b><span>{d.text}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>Running style</span>
            <div className="seg">
              {rules.styles.map((s) => (
                <button key={s.name} title={s.text} className={build.style === s.name ? "on" : ""} onClick={() => setBuild({ ...build, style: s.name as BuildIn["style"] })}>{s.name}</button>
              ))}
            </div>
            <span className="muted small">{rules.styles.find((s) => s.name === build.style)?.text}</span>
          </div>

          <div className="field">
            <span>Pace plan: how hard to run each third (Push is 6% faster but burns 50% more energy)</span>
            <div className="plan">
              {[0, 1, 2].map((i) => (
                <div key={i} className="plan-col">
                  <span className="muted small">{["First", "Middle", "Final"][i]} third</span>
                  <div className="seg vertical">
                    {([1, 2, 3] as const).map((v) => (
                      <button key={v} className={build.plan[i] === v ? "on" : ""} onClick={() => { const p = [...build.plan] as BuildIn["plan"]; p[i] = v; setBuild({ ...build, plan: p }); }}>{EFFORT_NAMES[v]}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="gallop">
            ⏱️ Practice gallop on these conditions: <b>{fmtTime(gallop.time)}</b>
            {gallop.spentAt !== null ? <> · runs out of gas at <b>{Math.round(gallop.spentAt)}m</b></> : <> · finishes with energy to spare</>}
            <div className="muted small">Running alone, so no slipstream. Other horses can change the picture.</div>
          </div>

          <div className="row">
            {broke ? (
              <button className="primary" onClick={() => setAskSignup(true)}>🥕 Out of carrots: get more</button>
            ) : (
              <button className="primary" disabled={busy || left < 0 || build.name.trim().length < 2} onClick={submit}>
                {entered ? "Update my entry" : full ? `🥕 Pony up ${rules.entryFee} carrots and get in line` : `🥕 Pony up ${rules.entryFee} carrots and enter`}
              </button>
            )}
            {entered && <button className="ghost" onClick={() => setOpen(false)}>Cancel</button>}
            <span className="muted small">{lobby.closesAt === null ? "Your entry starts the clock" : `Entries lock in ${fmtClock(closesIn)}`}</span>
          </div>
        </div>
        {msg && <div className="notice">{msg}</div>}
        </details>
    )}
    </>
  );
}
