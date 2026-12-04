"use client";
import { useCallback, useEffect, useState } from "react";
import { GameState } from "./types";

// The in-game crypto top-up: a small wallet in this browser that pays 1 cent per 100 carrots over MPP.
// Test mode only: the wallet lives on Tempo's test network, its dollars come free from a faucet and are
// worth nothing, and its key sits in this browser's storage. With real money this would be a passkey
// wallet, filled with Link through Stripe's onramp.
const KEY = "pr_test_wallet_key";

function loadKey(): `0x${string}` | null {
  try {
    const k = localStorage.getItem(KEY);
    return k && /^0x[0-9a-f]{64}$/i.test(k) ? (k as `0x${string}`) : null;
  } catch {
    return null;
  }
}

export default function Wallet({ state, refresh }: { state: GameState; refresh: () => void }) {
  const [key, setKey] = useState<`0x${string}` | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => setKey(loadKey()), []);
  useEffect(() => {
    if (!key) return setAddress(null);
    import("viem/accounts").then(({ privateKeyToAccount }) => setAddress(privateKeyToAccount(key).address));
  }, [key]);

  const readBalance = useCallback(async () => {
    if (!address) return;
    const d = await fetch(`/api/wallet?address=${address}`).then((r) => r.json()).catch(() => null);
    if (d?.ok) setBalance(d.balance);
  }, [address]);
  useEffect(() => {
    readBalance();
  }, [readBalance]);

  async function create() {
    const { generatePrivateKey } = await import("viem/accounts");
    const k = generatePrivateKey();
    try {
      localStorage.setItem(KEY, k);
    } catch {
      setMsg("This browser won't keep a wallet (private window?).");
      return;
    }
    setKey(k);
    setMsg("Wallet made. Add free test dollars to try it.");
  }

  async function fund() {
    if (!address) return;
    setBusy("fund");
    setMsg(null);
    const d = await fetch("/api/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) })
      .then((r) => r.json())
      .catch(() => ({ ok: false, error: "Couldn't reach the server." }));
    if (!d.ok) setMsg(d.error);
    else {
      setMsg("Test dollars are on the way.");
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        await readBalance();
      }
    }
    setBusy(null);
  }

  async function buy(packs: number) {
    if (!key || !state.player.payId) return;
    setBusy(`buy${packs}`);
    setMsg(`Paying ${packs}¢…`);
    try {
      const [{ Mppx, tempo }, { privateKeyToAccount }] = await Promise.all([import("mppx/client"), import("viem/accounts")]);
      const amount = (packs / 100).toFixed(2);
      const mppx = Mppx.create({ methods: [tempo({ account: privateKeyToAccount(key) })], polyfill: false, maxPayment: { value: amount, currency: "USD" } });
      const res = await mppx.fetch(`${window.location.origin}/api/buy/mpp?to=${state.player.payId}&packs=${packs}`);
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        setMsg(`Paid ${packs}¢: ${(d.carrots as number).toLocaleString()} carrots added.`);
        refresh();
      } else setMsg(d.error ?? `The payment didn't go through (${res.status}).`);
    } catch (e) {
      const m = (e as Error).message ?? "";
      setMsg(/insufficient|balance|funds/i.test(m) ? "Not enough test dollars. Add some first." : `The payment didn't go through: ${m.slice(0, 160)}`);
    }
    setBusy(null);
    readBalance();
  }

  function forget() {
    if (!confirm("Forget this test wallet? Its test dollars go with it.")) return;
    try {
      localStorage.removeItem(KEY);
    } catch {}
    setKey(null);
    setBalance(null);
    setMsg(null);
  }

  if (!state.payments.crypto) return <button disabled>Coming soon</button>;
  if (!key)
    return (
      <>
        <button className="primary" onClick={create}>Make a test wallet</button>
        <span className="muted small">A wallet just for this browser, on Tempo&apos;s test network.</span>
        {msg && <span className="muted small">{msg}</span>}
      </>
    );
  return (
    <>
      <span className="small">
        Wallet <code title={address ?? ""}>{address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "…"}</code>
        {" · "}
        {balance === null ? "…" : `$${balance.toFixed(2)} test dollars`}
      </span>
      <div className="wallet-buy">
        {[1, 5, 10].map((n) => (
          <button key={n} className={n === 1 ? "primary" : ""} disabled={!!busy} onClick={() => buy(n)}>
            {busy === `buy${n}` ? "Paying…" : `${(n * 100).toLocaleString()} for ${n}¢`}
          </button>
        ))}
      </div>
      <div className="wallet-buy">
        <button disabled={!!busy} onClick={fund}>{busy === "fund" ? "Adding…" : "Add free test dollars"}</button>
        <button className="linkish" onClick={forget}>Forget wallet</button>
      </div>
      {msg && <span className="muted small">{msg}</span>}
    </>
  );
}
