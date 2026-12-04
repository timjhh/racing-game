// Linking an AI agent to a player. The player asks the site for a short code, gives it to their agent,
// and the agent trades it (once, within 10 minutes) for a private token through the MCP server. The token
// lets the agent act for that player: buy carrots, enter races, read results. The player can unlink it
// from the browser at any time. Only a hash of each token is stored.
import { createHash, randomBytes, randomInt } from "crypto";
import { loadPlayer } from "./game";
import { nowSec } from "./schedule";
import { Player, store } from "./store";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L
export const CODE_TTL = 10 * 60;
export const MAX_AGENTS = 5;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const agentList = (p: Player) => (p.agents ?? []).map(({ id, name, at }) => ({ id, name, at }));

/** A fresh link code for this player. Any earlier code stops working. */
export async function newLinkCode(p: Player) {
  if ((p.agents ?? []).length >= MAX_AGENTS) throw new Error(`You can link up to ${MAX_AGENTS} agents. Unlink one first.`);
  const s = store();
  if (p.linkCode) await s.deleteLink(`pair:${p.linkCode.code}`);
  const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const expires = Math.floor(nowSec()) + CODE_TTL;
  await s.setLink(`pair:${code}`, `${p.uid}|${expires}`);
  p.linkCode = { code, expires };
  await s.savePlayer(p);
  return p.linkCode;
}

const cleanCode = (c: unknown) => String(c ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Trades a link code for an agent token. The code works once. */
export async function redeemLinkCode(rawCode: unknown, rawName: unknown) {
  const code = cleanCode(rawCode);
  const bad = new Error("That link code isn't valid. Codes last 10 minutes and work once; ask for a new one in the game.");
  if (!/^[2-9A-HJKMNP-Z]{6}$/.test(code)) throw bad;
  const s = store();
  const v = await s.getLink(`pair:${code}`);
  if (!v) throw bad;
  const [uid, exp] = v.split("|");
  if (!uid || !(Number(exp) > nowSec())) throw bad;
  if (!(await s.claimLink(`pairused:${code}`, uid))) throw bad;
  await s.deleteLink(`pair:${code}`);
  const p = await loadPlayer(uid);
  if (p.linkCode?.code !== code) throw bad;
  p.linkCode = undefined;
  p.agents ??= [];
  if (p.agents.length >= MAX_AGENTS) throw new Error(`That player already has ${MAX_AGENTS} agents linked.`);
  const token = `pr_agent_${randomBytes(24).toString("base64url")}`;
  const hash = sha(token);
  const name = String(rawName ?? "").replace(/[^\w .'-]/g, "").trim().slice(0, 40) || "AI agent";
  await s.setLink(`agent:${hash}`, uid);
  p.agents.push({ id: hash.slice(0, 12), name, at: Math.floor(nowSec()), hash });
  await s.savePlayer(p);
  return { token, player: p };
}

/** The player an agent token belongs to, or null if it's unknown or was unlinked. */
export async function playerForToken(token: unknown): Promise<Player | null> {
  if (typeof token !== "string" || !/^pr_agent_[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const hash = sha(token);
  const uid = await store().getLink(`agent:${hash}`);
  if (!uid) return null;
  const p = await loadPlayer(uid);
  return p.agents?.some((a) => a.hash === hash) ? p : null;
}

export async function unlinkAgent(p: Player, id: string) {
  const a = (p.agents ?? []).find((x) => x.id === id);
  if (!a) throw new Error("That agent isn't linked.");
  await store().deleteLink(`agent:${a.hash}`);
  p.agents = (p.agents ?? []).filter((x) => x.id !== id);
  await store().savePlayer(p);
}
