"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Scene from "./Scene";
import PonyUp from "./PonyUp";
import Loader from "./Loader";
import { ChatMessage, GameState, fmtClock, ordinal } from "./types";

export default function Game() {
  const [state, setState] = useState<GameState | null>(null);
  const [offset, setOffset] = useState(0); // server clock minus local clock, seconds
  const [error, setError] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  // The loading screen stays until fonts and the first race state are in, and at least a moment so it doesn't flash.
  const [artReady, setArtReady] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);

  useEffect(() => {
    const min = new Promise((r) => setTimeout(r, 900));
    const fonts = document.fonts?.ready ?? Promise.resolve();
    const cap = new Promise((r) => setTimeout(r, 6000));
    Promise.race([Promise.all([min, fonts]), cap]).then(() => setArtReady(true));
  }, []);
  const ready = artReady && !!state;
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setLoaderGone(true), 500);
    return () => clearTimeout(id);
  }, [ready]);

  const samples = useRef<{ rtt: number; off: number }[]>([]);
  const refresh = useCallback(async () => {
    try {
      const t0 = Date.now();
      const r = await fetch("/api/state", { cache: "no-store" });
      const d = (await r.json()) as GameState;
      const t1 = Date.now();
      // Keep the clock estimate from the quickest of the last few round trips, so network jitter
      // doesn't nudge the race clock back and forth every poll.
      samples.current = [...samples.current, { rtt: t1 - t0, off: d.now - (t0 + t1) / 2000 }].slice(-10);
      const best = samples.current.reduce((a, b) => (b.rtt < a.rtt ? b : a));
      setOffset((o) => (Math.abs(o - best.off) > 0.05 ? best.off : o));
      setState(d);
      setError(null);
    } catch {
      setError("Lost connection to the track. Retrying…");
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  if (!state) return <Loader />;

  return (
    <div className="app">
      {!loaderGone && <Loader leaving={ready} />}
      <Header state={state} offset={offset} refresh={refresh} sound={sound} setSound={setSound} />
      {error && <div className="notice">{error}</div>}
      {!state.config.sharedStore && (
        <div className="notice small">Prototype mode: players and chat are kept in this server&apos;s memory. Connect a Redis store before sharing it widely.</div>
      )}
      <main className="layout">
        <section className="main-col">
          <Scene state={state} offset={offset} sound={sound} />
          {state.lobby ? (
            <PonyUp key={state.lobby.raceId} state={state} offset={offset} refresh={refresh} />
          ) : (
            <div className="panel notice">🏇 They&apos;re racing! The lobby for the next race opens the moment this one finishes.</div>
          )}
          <HowToPlay state={state} />
        </section>
        <aside className="side-col">
          <Chat />
          <MyRaces state={state} />
          <Leaderboard state={state} />
        </aside>
      </main>
      <footer className="muted small">Carrots are play money. No real money is involved in this prototype.</footer>
    </div>
  );
}

function Header({ state, offset, refresh, sound, setSound }: { state: GameState; offset: number; refresh: () => void; sound: boolean; setSound: (v: boolean) => void }) {
  const [now, setNow] = useState(Date.now() / 1000);
  const [editing, setEditing] = useState(false);
  const [nick, setNick] = useState(state.player.nickname);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 500);
    return () => clearInterval(id);
  }, []);
  const serverNow = now + offset;
  const status = state.live ? "Race in progress" : `Next race in ${fmtClock(state.nextPost - serverNow)}`;

  async function saveNick() {
    const r = await fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nickname: nick }) });
    const d = await r.json();
    if (d.ok) {
      setEditing(false);
      refresh();
    } else alert(d.error);
  }
  async function allowance() {
    await fetch("/api/allowance", { method: "POST" });
    refresh();
  }

  return (
    <header className="header">
      <div className="brand">
        <span className="logo">🎠</span>
        <div>
          <div className="title">Paddock Rush</div>
        </div>
      </div>
      <div className="status">{status}</div>
      <div className="me">
        {editing ? (
          <span className="row">
            <input value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveNick()} />
            <button onClick={saveNick}>Save</button>
          </span>
        ) : (
          <button className="link" onClick={() => setEditing(true)} title="Change your name">{state.player.nickname} ✎</button>
        )}
        <span className="chips">🥕 {state.player.balance.toLocaleString()}</span>
        <button className="sound" onClick={() => setSound(!sound)} title="Track sounds">{sound ? "🔊" : "🔇"}</button>
        {state.player.canClaimAllowance && <button onClick={allowance}>Feed bag: +500 🥕</button>}
      </div>
    </header>
  );
}

function Chat() {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/chat?after=${last.current}`, { cache: "no-store" });
      const d = (await r.json()) as { messages: ChatMessage[] };
      if (d.messages.length) {
        last.current = d.messages[d.messages.length - 1].id;
        setMsgs((m) => [...m, ...d.messages].slice(-150));
      }
    } catch {}
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, [poll]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [msgs.length]);

  async function send() {
    if (!text.trim()) return;
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const d = await r.json();
    if (!d.ok) return setErr(d.error);
    setErr(null);
    setText("");
    poll();
  }

  return (
    <div className="panel chat">
      <div className="eyebrow">🗣️ Rail chat</div>
      <div className="chat-box" ref={box}>
        {msgs.length === 0 && <p className="muted small">Quiet at the rail. Say hello.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`msg ${m.kind}`}>
            {m.kind === "user" && <b>{m.nickname}: </b>}
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <div className="row">
        <input value={text} maxLength={280} placeholder="Talk to the rail…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button onClick={send}>Send</button>
      </div>
      {err && <div className="muted small">{err}</div>}
    </div>
  );
}

function MyRaces({ state }: { state: GameState }) {
  const p = state.player;
  return (
    <div className="panel">
      <div className="eyebrow">🏆 Your record</div>
      <div className="totals">
        <span><b>{p.totals.races}</b> races</span>
        <span><b>{p.totals.wins}</b> wins</span>
        <span><b>{p.totals.podiums}</b> podiums</span>
        <span><b>{p.totals.prizes}</b> carrots won</span>
      </div>
      <ul className="history">
        {p.history.length === 0 && <li className="muted small">No races yet.</li>}
        {p.history.map((h) => (
          <li key={h.raceId}>
            <span>{h.horse}</span>
            <span className="muted small">
              {h.status === "entered" && "in the lobby / running"}
              {h.status === "withdrawn" && "withdrawn"}
              {h.status === "refunded" && (h.place ? `${ordinal(h.place)} of ${h.field}, exhibition (refunded)` : "refunded")}
              {h.status === "done" && `${ordinal(h.place!)} of ${h.field}${h.prize ? `, won ${h.prize}` : ""}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Leaderboard({ state }: { state: GameState }) {
  return (
    <div className="panel">
      <div className="eyebrow">🌟 Top stables</div>
      {state.leaderboard.length === 0 ? <p className="muted small">Nobody has raced yet.</p> : (
        <ol className="leaders">
          {state.leaderboard.map((l, i) => <li key={i}><span>{l.nickname}</span><span>🥕 {l.balance.toLocaleString()}</span></li>)}
        </ol>
      )}
    </div>
  );
}

function HowToPlay({ state }: { state: GameState }) {
  const r = state.rules;
  return (
    <details className="panel how">
      <summary>📜 How it works</summary>
      <ul>
        <li>A race goes off every 15 minutes. The lobby for the next race opens when the current race finishes, and entries lock {state.config.entryLock} seconds before the gates open.</li>
        <li>To enter, you pony up {r.entryFee} carrots and build a horse for that race: name it, spread {r.statPoints} points across Grit, Whimsy and Spirit, pick one of the race&apos;s three trait cards, choose a running style and a pace plan.</li>
        <li>Every race card is different: distance, ground, weather and a twist. That is the roguelike part. A build that wins a short firm sprint can run out of gas in a long heavy race.</li>
        <li>No dice are rolled during a race. The same field on the same card always finishes the same way, so the builds and plans decide it. Ties go to whoever entered first.</li>
        <li>You race other players, never the house. Prizes are fixed before entries open: {r.prizes.join(", ")} carrots for 1st to 3rd. With fewer than {r.minForPrizes} entrants it runs as an exhibition: bot horses with random stats fill the gate, they never win prizes, and everyone is refunded.</li>
        <li>Use the practice gallop to test your build on the race&apos;s conditions before you enter.</li>
      </ul>
    </details>
  );
}
