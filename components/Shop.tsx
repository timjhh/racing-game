"use client";
import { useEffect, useRef, useState } from "react";
import { loadStripe, type StripeCheckoutElementsSdk, type StripeCheckoutLoadActionsSuccess } from "@stripe/stripe-js";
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

  // In-game checkout: Stripe's Payment Element opens right here in the carrot shop, as wide as the shop, and the
  // carrots land without leaving the page.
  const [open, setOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [total, setTotal] = useState<string | null>(null); // as Stripe formats it for this session
  const contactBox = useRef<HTMLDivElement>(null);
  const payBox = useRef<HTMLDivElement>(null);
  const live = useRef<{ sdk: StripeCheckoutElementsSdk; actions: StripeCheckoutLoadActionsSuccess; id: string } | null>(null);

  function teardown() {
    const sdk = live.current?.sdk;
    sdk?.getPaymentElement()?.destroy();
    sdk?.getContactDetailsElement()?.destroy();
    live.current = null;
  }
  function closeCheckout() {
    teardown();
    setOpen(false);
    setReady(false);
    setTotal(null);
    setPaying(false);
    setBusy(false);
  }
  useEffect(() => () => teardown(), []);

  async function confirmCredit(id: string) {
    for (let i = 0; i < 6; i++) {
      const d = await fetch("/api/buy/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: id }) })
        .then((r) => r.json())
        .catch(() => ({ ok: false }));
      if (d.ok) return true;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  }

  async function payNow() {
    const l = live.current;
    if (!l || paying) return;
    setPaying(true);
    setErr(null);
    const res = await l.actions.confirm({ redirect: "if_required" });
    if (res.type === "error") {
      setErr(res.error.message);
      setPaying(false);
      return;
    }
    const ok = await confirmCredit(l.id);
    closeCheckout();
    setDone(ok ? `🥕 ${card.carrots.toLocaleString()} carrots added. Thanks!` : "Payment received. Your carrots will show up in a moment.");
    refresh();
  }

  async function buyCard() {
    setBusy(true);
    setErr(null);
    setDone(null);
    const r = await fetch("/api/buy/checkout", { method: "POST" });
    const d = await r.json();
    if (d.ok && d.embedded && pay.publishableKey) {
      try {
        const stripe = await loadStripe(pay.publishableKey);
        if (!stripe) throw new Error("Couldn't load Stripe.");
        teardown();
        setOpen(true);
        const sdk = stripe.initCheckoutElementsSdk({
          clientSecret: d.clientSecret,
          elementsOptions: { appearance: { theme: "stripe", variables: { borderRadius: "10px", colorPrimary: "#e85d5d" } } },
        });
        const loaded = await sdk.loadActions();
        if (loaded.type === "error") throw new Error(loaded.error.message);
        live.current = { sdk, actions: loaded.actions, id: d.id };
        setTotal(loaded.actions.getSession().total.total.amount);
        await new Promise((r) => requestAnimationFrame(r)); // let the form's boxes render first
        if (contactBox.current) sdk.createContactDetailsElement().mount(contactBox.current);
        if (payBox.current) {
          const el = sdk.createPaymentElement();
          el.on("ready", () => setReady(true));
          el.mount(payBox.current);
        }
      } catch (e) {
        closeCheckout();
        setErr((e as Error).message || "Couldn't open checkout.");
      }
    } else if (d.ok && d.url) window.location.href = d.url;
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
          <b>{crypto.label}</b>
          <span>${(crypto.cents / 100).toFixed(2)} each · from a crypto wallet</span>
          {pay.testMode ? (
            <Wallet state={state} refresh={refresh} />
          ) : pay.crypto ? (
            <span className="muted small">Paid by an AI agent with a Tempo wallet. Link one under Connect your agent.</span>
          ) : (
            <button disabled>Coming soon</button>
          )}
        </div>
        <div className="pack">
          <b>{card.label}</b>
          <span>${(card.cents / 100).toFixed(2)} · {card.pays}</span>
          <button className="primary" disabled={!pay.card || busy} onClick={buyCard}>{pay.card ? (open ? "Checkout open below" : busy ? "Opening…" : "Buy") : "Coming soon"}</button>
        </div>
      </div>
      {open && (
        <div className="embedded-checkout">
          <div className="embedded-head">
            <b>Pay for {card.label}</b>
            <span>{total ?? ""}</span>
          </div>
          <div className="embedded-body">
            <div ref={contactBox} />
            <div ref={payBox} />
            {!ready && <div className="muted small">Loading the payment form…</div>}
            <div className="embedded-actions">
              <button className="primary" disabled={!ready || paying} onClick={payNow}>{paying ? "Paying…" : total ? "Pay " + total : "Pay"}</button>
              <button onClick={closeCheckout} disabled={paying}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {done && <div className="small">{done}</div>}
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
