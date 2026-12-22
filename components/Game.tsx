"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Scene from "./Scene";
import PonyUp from "./PonyUp";
import Loader from "./Loader";
import { CarrotShop, Progress, TackShop } from "./Shop";
import Agents from "./Agents";
import SignupDialog from "./SignupDialog";
import GoogleButton from "./GoogleButton";
import Safe, { reportClientError } from "./Safe";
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
      if (!r.ok) throw new Error(`state ${r.status}`);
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

  // Report crashes outside React (timers, sound, animation) once each, so outages can be traced.
  useEffect(() => {
    const seen = new Set<string>();
    const onErr = (e: ErrorEvent | PromiseRejectionEvent) => {
      const err = "reason" in e ? e.reason : e.error ?? e.message;
      const key = String(err instanceof Error ? err.message : err);
      if (seen.has(key) || seen.size > 5) return;
      seen.add(key);
      reportClientError("window", err);
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onErr);
    return () => {
      window.removeEventListener("error", onErr);
      window.removeEventListener("unhandledrejection", onErr);
    };
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  // Coming back from Stripe Checkout or Google sign-in: say how it went once, then tidy the address bar.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const msg =
      q.get("buy") === "done" ? "🥕 Carrots added. Thanks!" :
      q.get("buy") === "pending" ? "Payment received. Your carrots will show up in a moment." :
      q.get("buy") === "cancelled" ? "Checkout cancelled. Nothing was charged." :
      q.get("signin") === "done" ? "Signed in. Your carrots and badges now follow you to any device." :
      q.get("signin") === "failed" ? "Google sign-in didn't go through. Try again?" :
      q.get("signin") === "unavailable" ? "Google sign-in isn't set up yet." : null;
    if (msg) {
      setFlash(msg);
      window.history.replaceState(null, "", "/");
    }
  }, []);

  if (!state) return <Loader trouble={!!error} />;

  return (
    <div className="app">
      {!loaderGone && <Loader leaving={ready} />}
      <Safe name="header"><Header state={state} offset={offset} refresh={refresh} sound={sound} setSound={setSound} /></Safe>
      {error && <div className="notice">{error}</div>}
      {flash && <div className="notice" onClick={() => setFlash(null)}>{flash}</div>}
      {!state.config.sharedStore && (
        <div className="notice small">Prototype mode: players and chat are kept in this server&apos;s memory. Connect a Redis store before sharing it widely.</div>
      )}
      <main className="layout">
        <section className="main-col">
          <Safe name="race"><Scene state={state} offset={offset} sound={sound} /></Safe>
          {state.lobby ? (
            <Safe key={state.lobby.raceId} name="lobby"><PonyUp state={state} offset={offset} refresh={refresh} /></Safe>
          ) : (
            <div className="panel notice">🏇 They&apos;re racing! The lobby for the next race opens the moment this one finishes.</div>
          )}
          <Safe name="carrot shop"><CarrotShop state={state} refresh={refresh} /></Safe>
          <Safe name="agents"><Agents state={state} refresh={refresh} /></Safe>
          <Safe name="tack shop"><TackShop state={state} refresh={refresh} /></Safe>
          <Safe name="how to play"><HowToPlay state={state} /></Safe>
        </section>
        <aside className="side-col">
          <Safe name="chat"><Chat /></Safe>
          <Safe name="progress"><Progress state={state} /></Safe>
          <Safe name="my races"><MyRaces state={state} /></Safe>
          <Safe name="leaderboard"><Leaderboard state={state} /></Safe>
        </aside>
      </main>
      <footer className="muted small">{state.payments.testMode ? "Test mode: carrot packs use Stripe's sandbox, so no real money moves. " : ""}Races award trophies, badges and xp. Carrots can&apos;t be cashed out.</footer>
    </div>
  );
}

function Header({ state, offset, refresh, sound, setSound }: { state: GameState; offset: number; refresh: () => void; sound: boolean; setSound: (v: boolean) => void }) {
  const [now, setNow] = useState(Date.now() / 1000);
  const [editing, setEditing] = useState(false);
  const [askSignup, setAskSignup] = useState(false);
  const [nick, setNick] = useState(state.player.nickname);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 500);
    return () => clearInterval(id);
  }, []);
  const serverNow = now + offset;
  const status = state.live ? "Race in progress" : state.nextPost === null ? "Waiting for the first horse" : `Next race in ${fmtClock(state.nextPost - serverNow)}`;

  async function saveNick() {
    const r = await fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nickname: nick }) });
    const d = await r.json();
    if (d.ok) {
      setEditing(false);
      refresh();
    } else alert(d.error);
  }
  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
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
          <button className="link" onClick={() => (state.player.google ? setEditing(true) : setAskSignup(true))} title={state.player.google ? "Change your name" : "Sign in with Google to choose your name"}>{state.player.nickname} {state.player.google ? "✎" : "🔒"}</button>
        )}
        <span className="chips">🥕 {state.player.balance.toLocaleString()}</span>
        <button className="sound" onClick={() => setSound(!sound)} title="Track sounds">{sound ? "🔊" : "🔇"}</button>
        <a className="button" href="#carrots">Buy carrots</a>
        {state.player.google ? (
          <button className="link" onClick={signOut} title={state.player.google.email ?? undefined}>Sign out</button>
        ) : state.payments.google ? (
          <GoogleButton />
        ) : null}
      </div>
      {askSignup && <SignupDialog state={state} reason="name" onClose={() => setAskSignup(false)} />}
    </header>
  );
}

function Chat() {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const polling = useRef(false);
  const sending = useRef(false);

  // One poll at a time. Sending used to start a poll while the 2-second poll was still out, and both
  // brought back the new message, so it showed twice. Messages are also kept unique by id.
  const poll = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      const r = await fetch(`/api/chat?after=${last.current}`, { cache: "no-store" });
      const d = (await r.json()) as { messages: ChatMessage[] };
      const fresh = d.messages.filter((m) => m.id > last.current);
      if (fresh.length) {
        last.current = fresh[fresh.length - 1].id;
        setMsgs((m) => {
          const seen = new Set(m.map((x) => x.id));
          return [...m, ...fresh.filter((x) => !seen.has(x.id))].slice(-150);
        });
      }
    } catch {
    } finally {
      polling.current = false;
    }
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
    if (!text.trim() || sending.current) return;
    sending.current = true;
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const d = await r.json();
      if (!d.ok) return setErr(d.error);
      setErr(null);
      setText("");
    } catch {
      setErr("Couldn't send that. Try again.");
    } finally {
      sending.current = false;
    }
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
        <input value={text} maxLength={280} placeholder="Talk to the rail…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) { e.preventDefault(); send(); } }} />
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
        <span><b>{p.xp}</b> xp</span>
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
              {h.status === "done" && `${ordinal(h.place!)} of ${h.field}${h.trophy ? ` ${{ gold: "🥇", silver: "🥈", bronze: "🥉" }[h.trophy]}` : ""}${h.xp ? `, +${h.xp} xp` : ""}`}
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
          {state.leaderboard.map((l, i) => <li key={i}><span>{l.nickname}</span><span>⭐ {l.xp.toLocaleString()} xp · {l.wins} {l.wins === 1 ? "win" : "wins"}</span></li>)}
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
        <li>The clock for a race starts when the first horse enters, and the gates open {Math.round(state.config.lobbyTime / 60)} minutes later. While the gate is empty, nothing counts down. Entries lock {state.config.entryLock} seconds before the gates open, and the next lobby opens when the race finishes.</li>
          <li>The first player in the lobby is the host and can start the race early. If the host closes the game, the player who entered next takes over.</li>
        <li>Guests start with 100 carrots, enough for one race at {r.entryFee}. Sign in with Google for 1,000 more and to choose your own name, and buy more carrots when you run low. For each race you build a horse: name it, spread {r.statPoints} points across Grit, Whimsy and Spirit, pick one of your three trait cards, choose a running style and a pace plan.</li>
        <li>Every player is dealt their own three trait cards for each race: two traits and one prop. Props are gear your horse carries in the race, like skis that glide over snow or a kite that catches the wind. Props that suit the day&apos;s weather turn up more often.</li>
        <li>Finish in the top three and your horse goes on a streak: it keeps every card it raced with and adds the one you pick next time, up to five cards. Finish fourth or worse and the streak ends. Withdrawing doesn&apos;t touch a streak.</li>
        <li>Every race card is different: distance, ground, weather and a twist. That is the roguelike part. A build that wins a short firm sprint can run out of gas in a long heavy race.</li>
        <li>No dice are rolled during a race. The same field on the same card always finishes the same way, so the builds and plans decide it. Ties go to whoever entered first.</li>
        <li>You race other players, never the house. The top three win gold, silver and bronze trophies plus xp ({r.xp.place.join(", ")} on top of {r.xp.race} for running). Wins and trophies unlock badges. Races never pay out carrots.</li>
        <li>Every race runs at least {r.fieldSize} horses. Bot horses fill the empty spots, and one steps aside each time a player enters. Bots race for real, so you can race them for trophies and streaks, but they never win anything themselves.</li>
        <li>Buy carrots in the carrot shop: {r.packs.map((p) => `${p.label} for $${(p.cents / 100).toFixed(2)} (${p.pays})`).join(", or ")}. Spend them on entries or tack-shop items for your horse.</li>
        <li>Use the practice gallop to test your build on the race&apos;s conditions before you enter.</li>
      </ul>
    </details>
  );
}
