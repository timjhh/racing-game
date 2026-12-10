"use client";
import { useEffect, useState } from "react";
import { GameState } from "./types";
import { LINK_PACKS_FOR_AGENTS } from "@/lib/site";

// Connect an AI agent: the player gets a one-time code here, their agent links itself through the MCP
// server, and can then buy carrots and enter races for them. Unlink any time.
export default function Agents({ state, refresh }: { state: GameState; refresh: () => void }) {
  const [code, setCode] = useState<{ code: string; expires: number; mcpUrl: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const agents = state.player.agents ?? [];
  const mcpUrl = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp";

  useEffect(() => {
    if (!code) return;
    const tick = () => setLeft(Math.max(0, Math.round(code.expires - Date.now() / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [code]);
  // A code is used up once an agent links with it.
  const n = agents.length;
  const [seen, setSeen] = useState(n);
  useEffect(() => {
    if (n > seen && code) setCode(null);
    setSeen(n);
  }, [n, seen, code]);

  async function post(body: object) {
    const d = await fetch("/api/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json())
      .catch(() => ({ ok: false, error: "Couldn't reach the server." }));
    if (!d.ok) setErr(d.error);
    else setErr(null);
    return d;
  }
  async function getCode() {
    const d = await post({ action: "code" });
    if (d.ok) setCode(d);
  }
  async function unlink(id: string) {
    if ((await post({ action: "unlink", id })).ok) refresh();
  }
  function copy(label: string, text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  }

  const prompt = code ? `Add the Paddock Rush MCP server at ${code.mcpUrl} and link my player with code ${code.code}.` : "";
  return (
    <details className="panel agents" id="agents">
      <summary>🤖 Connect your agent</summary>
      <p className="muted small">Let an AI agent buy carrots and enter races for you, while you watch and race here. Agents pay 1¢ per 100 carrots from their own crypto wallet{LINK_PACKS_FOR_AGENTS ? ", or 50¢ for 5,000 carrots from a Link wallet (card, bank or Link balance)" : ""}.</p>
      {code && left > 0 ? (
        <div className="link-code">
          <div className="code-big">{code.code}</div>
          <div className="muted small">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} more.</div>
          <p className="small">Tell your agent:</p>
          <code className="small">{prompt}</code>
          <button onClick={() => copy("prompt", prompt)}>{copied === "prompt" ? "Copied" : "Copy"}</button>
        </div>
      ) : (
        <button className="primary" onClick={getCode}>{code ? "Get a new code" : "Get a link code"}</button>
      )}
      <p className="small">
        MCP server: <code>{mcpUrl}</code> <button className="linkish" onClick={() => copy("url", mcpUrl)}>{copied === "url" ? "Copied" : "Copy"}</button>
      </p>
      {agents.length > 0 && (
        <ul className="agent-list">
          {agents.map((a) => (
            <li key={a.id}>
              <span>🤖 {a.name} <span className="muted small">linked {new Date(a.at * 1000).toLocaleDateString()}</span></span>
              <button onClick={() => unlink(a.id)}>Unlink</button>
            </li>
          ))}
        </ul>
      )}
      {state.player.payId && (
        <p className="muted small">
          Your pay id is <code>{state.player.payId}</code>. Anyone can add carrots with it, but only you and your linked agents can spend them.
        </p>
      )}
      {err && <div className="muted small">{err}</div>}
    </details>
  );
}
