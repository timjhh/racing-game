// Storage for players, race entries and chat. Uses Postgres (Neon, over its HTTPS query endpoint) when
// DATABASE_URL is set, Upstash Redis (or Vercel KV) when its env vars are set, and an in-memory store
// otherwise (fine for local dev, not shared across serverless instances).
import type { Build, Runner } from "./engine";
import type { Look, Totals, TraitId } from "./data";
import { isMainSite } from "./site";

export type Entry = Runner & { uid: string; fee: number; look?: Look; queuedFrom?: number }; // queuedFrom: the full race it waited in line for

export type HistoryItem = {
  raceId: number;
  horse: string;
  status: "entered" | "done" | "refunded" | "withdrawn";
  place?: number;
  field?: number;
  prize?: number;
  exhibition?: boolean;
  fee?: number; // carrots paid to enter (0 for an old free first race)
  trophy?: "gold" | "silver" | "bronze";
  xp?: number;
};

export type Player = {
  uid: string;
  nickname: string;
  balance: number;
  createdAt: number;
  lastAllowance: number;
  lastChatAt: number;
  lastBuild?: Build;
  history: HistoryItem[];
  totals: Totals;
  v?: number; // economy version: 2 = bought carrots, trophies instead of carrot prizes
  freeRaceUsed?: boolean;
  owned?: string[]; // cosmetics bought
  look?: Look; // cosmetics being worn
  badges?: { id: string; at: number }[];
  payId?: string; // public id other people or agents can pay carrots to
  google?: { sub: string; email?: string; name?: string };
  signupBonus?: boolean; // got the one-time carrots for signing in with Google
  // A streak of top-three finishes in trophy races. The horse keeps these cards into its next race;
  // finishing fourth or worse in a trophy race ends it. Exhibitions and withdrawals leave it alone.
  streak?: { cards: TraitId[]; races: number };
  purchases?: { key: string; carrots: number; via: string; at: number }[];
  linkCode?: { code: string; expires: number }; // the one agent link code that's open right now
  agents?: { id: string; name: string; at: number; hash: string }[]; // AI agents linked to this player
};

export type LeaderRow = { nickname: string; xp: number; wins: number };

export type ChatMessage = { id: number; nickname: string; text: string; at: number; kind: "user" | "system" };

export interface Store {
  getPlayer(uid: string): Promise<Player | null>;
  savePlayer(p: Player): Promise<void>;
  getEntries(raceId: number): Promise<Entry[]>;
  putEntry(raceId: number, e: Entry): Promise<void>;
  removeEntry(raceId: number, uid: string): Promise<void>;
  addChat(m: Omit<ChatMessage, "id">): Promise<ChatMessage>;
  getChat(after: number): Promise<ChatMessage[]>;
  setOnce(key: string): Promise<boolean>;
  leaderboard(n: number): Promise<LeaderRow[]>;
  /** Link a sign-in (e.g. "google:<sub>") or a pay id to a player uid. */
  getLink(key: string): Promise<string | null>;
  setLink(key: string, uid: string): Promise<void>;
  /** Permanently claim a key (e.g. a payment id) for a uid. True only for the first claim. */
  claimLink(key: string, uid: string): Promise<boolean>;
  deleteLink(key: string): Promise<void>;
  /** Keep a short trail of errors (server and browser) so outages can be traced afterwards. */
  addLog(text: string): Promise<void>;
  getLogs(n: number): Promise<{ at: number; text: string }[]>;
}

const xpOf = (p: Player) => p.totals.xp ?? 0;
// Tables (Postgres) and keys (Redis) start with this, so a test branch can share a database without
// touching the live game's rows.
// Table and key prefix: paddockrush.com (the main site) uses "rg", the test site its own "rgtest" tables, so
// both can share one database without touching each other's players or races. RG_TABLE_PREFIX overrides.
const PREFIX = /^[a-z_]{1,20}$/.test(process.env.RG_TABLE_PREFIX ?? "") ? process.env.RG_TABLE_PREFIX! : isMainSite ? "rg" : "rgtest";

const CHAT_KEEP = 200;
const LOG_KEEP = 300;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

class MemoryStore implements Store {
  players = new Map<string, Player>();
  entries = new Map<number, Map<string, Entry>>();
  chat: ChatMessage[] = [];
  seq = 0;
  flags = new Set<string>();
  links = new Map<string, string>();
  async getPlayer(uid: string) {
    const p = this.players.get(uid);
    return p ? clone(p) : null;
  }
  async savePlayer(p: Player) {
    this.players.set(p.uid, clone(p));
  }
  async getEntries(raceId: number) {
    return [...(this.entries.get(raceId)?.values() ?? [])].map(clone);
  }
  async putEntry(raceId: number, e: Entry) {
    if (!this.entries.has(raceId)) this.entries.set(raceId, new Map());
    this.entries.get(raceId)!.set(e.uid, clone(e));
    for (const k of this.entries.keys()) if (k < raceId - 200) this.entries.delete(k);
  }
  async removeEntry(raceId: number, uid: string) {
    this.entries.get(raceId)?.delete(uid);
  }
  async addChat(m: Omit<ChatMessage, "id">) {
    const msg = { ...m, id: ++this.seq };
    this.chat.push(msg);
    if (this.chat.length > CHAT_KEEP) this.chat = this.chat.slice(-CHAT_KEEP);
    return msg;
  }
  async getChat(after: number) {
    return this.chat.filter((m) => m.id > after).slice(-100);
  }
  async setOnce(key: string) {
    if (this.flags.has(key)) return false;
    this.flags.add(key);
    return true;
  }
  async leaderboard(n: number) {
    return [...this.players.values()]
      .filter((p) => p.totals.races > 0)
      .sort((a, b) => xpOf(b) - xpOf(a))
      .slice(0, n)
      .map((p) => ({ nickname: p.nickname, xp: xpOf(p), wins: p.totals.wins }));
  }
  async getLink(key: string) {
    return this.links.get(key) ?? null;
  }
  async setLink(key: string, uid: string) {
    this.links.set(key, uid);
  }
  async claimLink(key: string, uid: string) {
    if (this.links.has(key)) return false;
    this.links.set(key, uid);
    return true;
  }
  logs: { at: number; text: string }[] = [];
  async addLog(text: string) {
    this.logs.push({ at: Date.now() / 1000, text });
    if (this.logs.length > LOG_KEEP) this.logs = this.logs.slice(-LOG_KEEP);
  }
  async getLogs(n: number) {
    return this.logs.slice(-n).reverse();
  }
  async deleteLink(key: string) {
    this.links.delete(key);
  }
}

class RedisStore implements Store {
  constructor(private url: string, private token: string) {}
  private async cmd<T = unknown>(...args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    const json = (await res.json()) as { result?: T; error?: string };
    if (json.error) throw new Error(json.error);
    return json.result as T;
  }
  async getPlayer(uid: string) {
    const s = await this.cmd<string | null>("GET", `${PREFIX}:player:${uid}`);
    return s ? (JSON.parse(s) as Player) : null;
  }
  async savePlayer(p: Player) {
    await this.cmd("SET", `${PREFIX}:player:${p.uid}`, JSON.stringify(p), "EX", 60 * 60 * 24 * 90);
    if (p.totals.races > 0) {
      await this.cmd("ZADD", `${PREFIX}:lb`, xpOf(p), p.uid);
      await this.cmd("HSET", `${PREFIX}:names`, p.uid, p.nickname);
    }
  }
  async getEntries(raceId: number) {
    const raw = await this.cmd<string[]>("HVALS", `${PREFIX}:entries:${raceId}`);
    return (raw ?? []).map((s) => JSON.parse(s) as Entry);
  }
  async putEntry(raceId: number, e: Entry) {
    await this.cmd("HSET", `${PREFIX}:entries:${raceId}`, e.uid, JSON.stringify(e));
    await this.cmd("EXPIRE", `${PREFIX}:entries:${raceId}`, 60 * 60 * 24 * 3);
  }
  async removeEntry(raceId: number, uid: string) {
    await this.cmd("HDEL", `${PREFIX}:entries:${raceId}`, uid);
  }
  async addChat(m: Omit<ChatMessage, "id">) {
    const id = await this.cmd<number>("INCR", `${PREFIX}:chat:seq`);
    const msg = { ...m, id };
    await this.cmd("RPUSH", `${PREFIX}:chat`, JSON.stringify(msg));
    await this.cmd("LTRIM", `${PREFIX}:chat`, -CHAT_KEEP, -1);
    return msg;
  }
  async getChat(after: number) {
    const raw = await this.cmd<string[]>("LRANGE", `${PREFIX}:chat`, -100, -1);
    return raw.map((s) => JSON.parse(s) as ChatMessage).filter((m) => m.id > after).sort((a, b) => a.id - b.id);
  }
  async setOnce(key: string) {
    const r = await this.cmd<string | null>("SET", `${PREFIX}:flag:${key}`, "1", "NX", "EX", 60 * 60 * 24);
    return r === "OK";
  }
  async leaderboard(n: number) {
    const raw = await this.cmd<string[]>("ZREVRANGE", `${PREFIX}:lb`, 0, n - 1, "WITHSCORES");
    const out: LeaderRow[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      const p = await this.getPlayer(raw[i]);
      out.push({ nickname: p?.nickname ?? "Player", xp: Number(raw[i + 1]), wins: p?.totals.wins ?? 0 });
    }
    return out;
  }
  async getLink(key: string) {
    return this.cmd<string | null>("GET", `${PREFIX}:link:${key}`);
  }
  async setLink(key: string, uid: string) {
    await this.cmd("SET", `${PREFIX}:link:${key}`, uid);
  }
  async claimLink(key: string, uid: string) {
    return (await this.cmd<string | null>("SET", `${PREFIX}:link:${key}`, uid, "NX")) === "OK";
  }
  async addLog(text: string) {
    await this.cmd("LPUSH", `${PREFIX}:logs`, JSON.stringify({ at: Date.now() / 1000, text }));
    await this.cmd("LTRIM", `${PREFIX}:logs`, 0, LOG_KEEP - 1);
  }
  async getLogs(n: number) {
    const raw = await this.cmd<string[]>("LRANGE", `${PREFIX}:logs`, 0, n - 1);
    return raw.map((x) => JSON.parse(x) as { at: number; text: string });
  }
  async deleteLink(key: string) {
    await this.cmd("DEL", `${PREFIX}:link:${key}`);
  }
}

// Neon Postgres over HTTPS: one fetch per query, no driver needed. Values come back as text.
class PgStore implements Store {
  private endpoint: string;
  private ready: Promise<void> | null = null;
  constructor(private conn: string) {
    const host = new URL(conn).hostname;
    this.endpoint = `https://${host.replace(/^[^.]+\./, "api.")}/sql`;
  }
  private async raw(query: string, params: unknown[] = []): Promise<(string | null)[][]> {
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": this.conn,
        "Neon-Raw-Text-Output": "true",
        "Neon-Array-Mode": "true",
      },
      body: JSON.stringify({ query, params }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { rows?: (string | null)[][]; message?: string };
    if (!res.ok) throw new Error(`Database error: ${json.message ?? res.status}`);
    return json.rows ?? [];
  }
  private async q(query: string, params: unknown[] = []) {
    if (!this.ready) {
      this.ready = (async () => {
        for (const ddl of [
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_players (uid text PRIMARY KEY, nickname text NOT NULL, balance integer NOT NULL, races integer NOT NULL DEFAULT 0, data text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`,
          `CREATE INDEX IF NOT EXISTS ${PREFIX}_players_lb ON ${PREFIX}_players (balance DESC) WHERE races > 0`,
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_entries (race_id bigint NOT NULL, uid text NOT NULL, data text NOT NULL, PRIMARY KEY (race_id, uid))`,
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_chat (id bigserial PRIMARY KEY, data text NOT NULL)`,
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_flags (key text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())`,
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_links (key text PRIMARY KEY, uid text NOT NULL)`,
          `CREATE TABLE IF NOT EXISTS ${PREFIX}_logs (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), data text NOT NULL)`,
        ])
          await this.raw(ddl);
      })().catch((e) => {
        this.ready = null;
        throw e;
      });
    }
    await this.ready;
    return this.raw(query, params);
  }
  async getPlayer(uid: string) {
    const rows = await this.q(`SELECT data FROM ${PREFIX}_players WHERE uid = $1`, [uid]);
    return rows[0]?.[0] ? (JSON.parse(rows[0][0]) as Player) : null;
  }
  async savePlayer(p: Player) {
    // The balance column holds experience points here, which is what the leaderboard ranks by.
    await this.q(
      `INSERT INTO ${PREFIX}_players (uid, nickname, balance, races, data, updated_at) VALUES ($1, $2, $3, $4, $5, now()) ` +
        "ON CONFLICT (uid) DO UPDATE SET nickname = EXCLUDED.nickname, balance = EXCLUDED.balance, races = EXCLUDED.races, data = EXCLUDED.data, updated_at = now()",
      [p.uid, p.nickname, xpOf(p), p.totals.races, JSON.stringify(p)],
    );
  }
  async getEntries(raceId: number) {
    const rows = await this.q(`SELECT data FROM ${PREFIX}_entries WHERE race_id = $1`, [raceId]);
    return rows.map((r) => JSON.parse(r[0] as string) as Entry);
  }
  async putEntry(raceId: number, e: Entry) {
    await this.q(
      `INSERT INTO ${PREFIX}_entries (race_id, uid, data) VALUES ($1, $2, $3) ON CONFLICT (race_id, uid) DO UPDATE SET data = EXCLUDED.data`,
      [raceId, e.uid, JSON.stringify(e)],
    );
    if (raceId % 20 === 0) await this.q(`DELETE FROM ${PREFIX}_entries WHERE race_id < $1`, [raceId - 300]);
  }
  async removeEntry(raceId: number, uid: string) {
    await this.q(`DELETE FROM ${PREFIX}_entries WHERE race_id = $1 AND uid = $2`, [raceId, uid]);
  }
  async addChat(m: Omit<ChatMessage, "id">) {
    const rows = await this.q(`INSERT INTO ${PREFIX}_chat (data) VALUES ($1) RETURNING id`, [JSON.stringify(m)]);
    const id = Number(rows[0][0]);
    if (id % 50 === 0) await this.q(`DELETE FROM ${PREFIX}_chat WHERE id <= $1`, [id - CHAT_KEEP]);
    return { ...m, id };
  }
  async getChat(after: number) {
    const rows = await this.q(`SELECT id, data FROM ${PREFIX}_chat WHERE id > $1 ORDER BY id DESC LIMIT 100`, [after]);
    return rows.map((r) => ({ ...(JSON.parse(r[1] as string) as Omit<ChatMessage, "id">), id: Number(r[0]) })).reverse();
  }
  async setOnce(key: string) {
    const rows = await this.q(`INSERT INTO ${PREFIX}_flags (key) VALUES ($1) ON CONFLICT (key) DO NOTHING RETURNING key`, [key]);
    if (Math.random() < 0.02) await this.q(`DELETE FROM ${PREFIX}_flags WHERE created_at < now() - interval '3 days'`);
    return rows.length === 1;
  }
  async addLog(text: string) {
    const rows = await this.q(`INSERT INTO ${PREFIX}_logs (data) VALUES ($1) RETURNING id`, [text]);
    const id = Number(rows[0][0]);
    if (id % 50 === 0) await this.q(`DELETE FROM ${PREFIX}_logs WHERE id <= $1`, [id - LOG_KEEP]);
  }
  async getLogs(n: number) {
    const rows = await this.q(`SELECT extract(epoch from at), data FROM ${PREFIX}_logs ORDER BY id DESC LIMIT $1`, [n]);
    return rows.map((r) => ({ at: Number(r[0]), text: r[1] ?? "" }));
  }
  async deleteLink(key: string) {
    await this.q(`DELETE FROM ${PREFIX}_links WHERE key = $1`, [key]);
  }
  async leaderboard(n: number) {
    const rows = await this.q(`SELECT nickname, balance, data FROM ${PREFIX}_players WHERE races > 0 ORDER BY balance DESC LIMIT $1`, [n]);
    return rows.map((r) => ({ nickname: r[0] ?? "Player", xp: Number(r[1]), wins: (JSON.parse(r[2] ?? "{}") as Player).totals?.wins ?? 0 }));
  }
  async getLink(key: string) {
    const rows = await this.q(`SELECT uid FROM ${PREFIX}_links WHERE key = $1`, [key]);
    return rows[0]?.[0] ?? null;
  }
  async setLink(key: string, uid: string) {
    await this.q(`INSERT INTO ${PREFIX}_links (key, uid) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET uid = EXCLUDED.uid`, [key, uid]);
  }
  async claimLink(key: string, uid: string) {
    const rows = await this.q(`INSERT INTO ${PREFIX}_links (key, uid) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key`, [key, uid]);
    return rows.length === 1;
  }
}

const g = globalThis as unknown as { __store?: Store };
const env = () => ({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});
export function store(): Store {
  if (!g.__store) {
    const { url, token } = env();
    const db = process.env.DATABASE_URL;
    g.__store = db ? new PgStore(db) : url && token ? new RedisStore(url, token) : new MemoryStore();
  }
  return g.__store;
}
export const usingSharedStore = () => Boolean(process.env.DATABASE_URL || (env().url && env().token));

/** One Postgres statement returning rows as objects, for libraries that bring their own tables (MPP's replay store). */
export async function sqlRows(query: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const conn = process.env.DATABASE_URL;
  if (!conn) throw new Error("No database.");
  const host = new URL(conn).hostname;
  const res = await fetch(`https://${host.replace(/^[^.]+\./, "api.")}/sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Neon-Connection-String": conn },
    body: JSON.stringify({ query, params }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { rows?: Record<string, unknown>[]; message?: string };
  if (!res.ok) throw new Error(`Database error: ${json.message ?? res.status}`);
  return json.rows ?? [];
}
export const tablePrefix = () => PREFIX;
