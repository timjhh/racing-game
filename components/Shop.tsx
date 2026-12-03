"use client";
import { useEffect, useRef, useState } from "react";
import HorseArt from "./HorseArt";
import Wallet from "./Wallet";
import { GameState, Look } from "./types";

// Carrot packs, the tack shop (cosmetics) and the player's progress.

export function CarrotShop({ state, refresh }: { state: GameState; refresh: () => void }) {
  const pay = state.payments;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const card = state.rules.packs.find((p) => p.id === "card")!;
  const crypto = state.rules.packs.find((p) => p.id === "crypto")!;

  async function buyCard() {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/buy/checkout", { method: "POST" });
    const d = await r.json();
    if (d.ok && d.url) window.location.href = d.url;
    else {
      setErr(d.error ?? "Couldn't start checkout.");
      setBusy(false);
    }
  }

  return (
    <div className="panel shop" id="carrots">
      <div className="eyebrow">🥕 Carrot shop {pay.testMode && <span className="tag">test mode</span>}</div>
      <p className="muted small">Carrots pay race entries and tack-shop items. Guests start with 100, enough for one race{state.player.signupCarrots ? `, and signing in with Google adds ${state.player.signupCarrots.toLocaleString()} more` : ""}. Carrots can&apos;t be cashed out.</p>
      <div className="packs">
        <div className="pack">
          <b>{card.label}</b>
          <span>${(card.cents / 100).toFixed(2)} · {card.pays}</span>
          <button className="primary" disabled={!pay.card || busy} onClick={buyCard}>{pay.card ? (busy ? "Opening…" : "Buy") : "Coming soon"}</button>
        </div>
        <div className="pack">
          <b>{crypto.label}</b>
          <span>${(crypto.cents / 100).toFixed(2)} each · from a crypto wallet</span>
          <Wallet state={state} refresh={refresh} />
        </div>
      </div>
      {err && <div className="muted small">{err}</div>}
      {pay.testMode && <p className="muted small">Test mode: no real money moves. Cards: use Stripe&apos;s test card 4242 4242 4242 4242. Crypto: test dollars on Tempo&apos;s test network, worth nothing.</p>}
    </div>
  );
}

export function TackShop({ state, refresh }: { state: GameState; refresh: () => void }) {
  const p = state.player;
  const [err, setErr] = useState<string | null>(null);
  // Wear and take off change the horse at once; the save runs after, and a failed save puts the old look back.
  const [pending, setPending] = useState<Look | null>(null);
  const seq = useRef(0);
  const look = pending ?? p.look;
  const [preview, setPreview] = useState<Look>(p.look);
  useEffect(() => {
    if (pending && sameLook(pending, p.look)) setPending(null);
  }, [pending, p.look]);

  async function wear(slot: keyof Look, id: string | null) {
    const before = look;
    const next = { ...look, [slot]: id } as Look;
    const mine = ++seq.current;
    setPending(next);
    setPreview(next);
    setErr(null);
    let ok = false;
    let error = "Couldn't save that. Try again.";
    try {
      const r = await fetch("/api/shop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "wear", slot, id }) });
      const d = await r.json();
      ok = !!d.ok;
      if (!ok && d.error) error = d.error;
    } catch {
      ok = false;
    }
    if (mine !== seq.current) return; // a newer click has taken over
    if (ok) refresh();
    else {
      setPending(sameLook(before, p.look) ? null : before);
      setPreview(before);
      setErr(error);
    }
  }

  async function act(body: object) {
    const r = await fetch("/api/shop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!d.ok) setErr(d.error);
    else {
      setErr(null);
      setPreview(d.look);
      refresh();
    }
  }
  const build = p.lastBuild;
  return (
    <details className="panel tack">
      <summary>🎩 Tack shop</summary>
      <div className="tack-row">
        <HorseArt silk={build?.silk ?? "#ff6b6b"} trim={build?.trim ?? "#ffd166"} coat={build?.coat ?? 0} name={build?.name ?? "Your horse"} look={preview} size={150} />
        <ul className="tack-list">
          {state.rules.cosmetics.map((c) => {
            const owned = p.owned.includes(c.id);
            const worn = look[c.slot] === c.id;
            return (
              <li key={c.id} onMouseEnter={() => setPreview({ ...look, [c.slot]: c.id })} onMouseLeave={() => setPreview(look)}>
                <span>{c.emoji} {c.name}</span>
                {owned ? (
                  <button onClick={() => wear(c.slot, worn ? null : c.id)}>{worn ? "Take off" : "Wear"}</button>
                ) : (
                  <button disabled={p.balance < c.price} onClick={() => act({ action: "buy", id: c.id })}>🥕 {c.price.toLocaleString()}</button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {err && <div className="muted small">{err}</div>}
      <p className="muted small">Your horse wears these in every race you enter.</p>
    </details>
  );
}

function sameLook(a: Look, b: Look) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Look>;
  return [...keys].every((k) => (a[k] ?? null) === (b[k] ?? null));
}

export function Progress({ state }: { state: GameState }) {
  const p = state.player;
  const span = Math.max(1, p.levelNext - p.levelFloor);
  const pct = Math.min(100, Math.round(((p.xp - p.levelFloor) / span) * 100));
  const earned = new Set(p.badges.map((b) => b.id));
  return (
    <div className="panel">
      <div className="eyebrow level-head">
        <span>⭐ Level {p.level}</span>
        {!p.google && state.payments.google && <a className="level-signin" href="/api/auth/google">Sign in to track your progress</a>}
      </div>
      <div className="xpbar" title={`${p.xp} xp`}><i style={{ width: `${pct}%` }} /></div>
      <div className="muted small">{p.xp - p.levelFloor} / {span} xp to level {p.level + 1}</div>
      <div className="trophies">
        <span>🥇 {p.totals.gold ?? 0}</span><span>🥈 {p.totals.silver ?? 0}</span><span>🥉 {p.totals.bronze ?? 0}</span>
      </div>
      <div className="badges">
        {state.rules.badges.map((b) => (
          <span key={b.id} className={`badge ${earned.has(b.id) ? "got" : ""}`} title={`${b.name}: ${b.text}`}>{b.emoji}</span>
        ))}
      </div>
    </div>
  );
}
