"use client";
import { useState } from "react";
import HorseArt from "./HorseArt";
import { GameState, Look } from "./types";

// Carrot packs, the tack shop (cosmetics) and the player's progress.

export function CarrotShop({ state }: { state: GameState }) {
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

  const mppUrl = typeof window !== "undefined" && state.player.payId ? `${window.location.origin}/api/buy/mpp?to=${state.player.payId}` : "";
  return (
    <div className="panel shop" id="carrots">
      <div className="eyebrow">🥕 Carrot shop {pay.testMode && <span className="tag">test mode</span>}</div>
      <p className="muted small">Carrots pay race entries and tack-shop items. {state.player.freeRace ? "Your first race is free." : ""} Carrots can&apos;t be cashed out.</p>
      <div className="packs">
        <div className="pack">
          <b>{card.label}</b>
          <span>${(card.cents / 100).toFixed(2)} · {card.pays}</span>
          <button className="primary" disabled={!pay.card || busy} onClick={buyCard}>{pay.card ? (busy ? "Opening…" : "Buy") : "Coming soon"}</button>
        </div>
        <div className="pack">
          <b>{crypto.label}</b>
          <span>${(crypto.cents / 100).toFixed(2)} · {crypto.pays}</span>
          {pay.crypto && mppUrl ? (
            <>
              <code className="small">npx mppx {mppUrl}</code>
              <button onClick={() => navigator.clipboard?.writeText(`npx mppx ${mppUrl}`)}>Copy</button>
            </>
          ) : (
            <button disabled>Coming soon</button>
          )}
        </div>
      </div>
      {err && <div className="muted small">{err}</div>}
      {pay.testMode && <p className="muted small">Test mode: no real money moves. Use Stripe&apos;s test card 4242 4242 4242 4242.</p>}
    </div>
  );
}

export function TackShop({ state, refresh }: { state: GameState; refresh: () => void }) {
  const p = state.player;
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<Look>(p.look);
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
            const worn = p.look[c.slot] === c.id;
            return (
              <li key={c.id} onMouseEnter={() => setPreview({ ...p.look, [c.slot]: c.id })} onMouseLeave={() => setPreview(p.look)}>
                <span>{c.emoji} {c.name}</span>
                {owned ? (
                  <button onClick={() => act({ action: "wear", slot: c.slot, id: worn ? null : c.id })}>{worn ? "Take off" : "Wear"}</button>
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

export function Progress({ state }: { state: GameState }) {
  const p = state.player;
  const span = Math.max(1, p.levelNext - p.levelFloor);
  const pct = Math.min(100, Math.round(((p.xp - p.levelFloor) / span) * 100));
  const earned = new Set(p.badges.map((b) => b.id));
  return (
    <div className="panel">
      <div className="eyebrow">⭐ Level {p.level}</div>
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
