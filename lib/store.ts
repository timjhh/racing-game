// Storage for players, race entries and chat. Uses Upstash Redis (or Vercel KV) when its env vars are set,
// and an in-memory store otherwise (fine for local dev, not shared across serverless instances).
import type { Build, Runner } from "./engine";

export type Entry = Runner & { uid: string; fee: number };

export type HistoryItem = {
  raceId: number;
  horse: string;
  status: "entered" | "done" | "refunded" | "withdrawn";
  place?: number;
  field?: number;
  prize?: number;
  exhibition?: boolean;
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
  totals: { races: number; wins: number; podiums: number; prizes: number };
};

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
  leaderboard(n: number): Promise<{ nickname: string; balance: number }[]>;
}

const CHAT_KEEP = 200;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

class MemoryStore implements Store {
  players = new Map<string, Player>();
  entries = new Map<number, Map<string, Entry>>();
  chat: ChatMessage[] = [];
  seq = 0;
  flags = new Set<string>();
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
      .sort((a, b) => b.balance - a.balance)
      .slice(0, n)
      .map((p) => ({ nickname: p.nickname, balance: p.balance }));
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
    const s = await this.cmd<string | null>("GET", `rg:player:${uid}`);
    return s ? (JSON.parse(s) as Player) : null;
  }
  async savePlayer(p: Player) {
    await this.cmd("SET", `rg:player:${p.uid}`, JSON.stringify(p), "EX", 60 * 60 * 24 * 90);
    if (p.totals.races > 0) {
      await this.cmd("ZADD", "rg:lb", p.balance, p.uid);
      await this.cmd("HSET", "rg:names", p.uid, p.nickname);
    }
  }
  async getEntries(raceId: number) {
    const raw = await this.cmd<string[]>("HVALS", `rg:entries:${raceId}`);
    return (raw ?? []).map((s) => JSON.parse(s) as Entry);
  }
  async putEntry(raceId: number, e: Entry) {
    await this.cmd("HSET", `rg:entries:${raceId}`, e.uid, JSON.stringify(e));
    await this.cmd("EXPIRE", `rg:entries:${raceId}`, 60 * 60 * 24 * 3);
  }
  async removeEntry(raceId: number, uid: string) {
    await this.cmd("HDEL", `rg:entries:${raceId}`, uid);
  }
  async addChat(m: Omit<ChatMessage, "id">) {
    const id = await this.cmd<number>("INCR", "rg:chat:seq");
    const msg = { ...m, id };
    await this.cmd("RPUSH", "rg:chat", JSON.stringify(msg));
    await this.cmd("LTRIM", "rg:chat", -CHAT_KEEP, -1);
    return msg;
  }
  async getChat(after: number) {
    const raw = await this.cmd<string[]>("LRANGE", "rg:chat", -100, -1);
    return raw.map((s) => JSON.parse(s) as ChatMessage).filter((m) => m.id > after).sort((a, b) => a.id - b.id);
  }
  async setOnce(key: string) {
    const r = await this.cmd<string | null>("SET", `rg:flag:${key}`, "1", "NX", "EX", 60 * 60 * 24);
    return r === "OK";
  }
  async leaderboard(n: number) {
    const raw = await this.cmd<string[]>("ZREVRANGE", "rg:lb", 0, n - 1, "WITHSCORES");
    const out: { nickname: string; balance: number }[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      const name = await this.cmd<string | null>("HGET", "rg:names", raw[i]);
      out.push({ nickname: name ?? "Player", balance: Number(raw[i + 1]) });
    }
    return out;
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
    g.__store = url && token ? new RedisStore(url, token) : new MemoryStore();
  }
  return g.__store;
}
export const usingSharedStore = () => Boolean(env().url && env().token);
