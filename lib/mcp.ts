// The Paddock Rush MCP server, for AI agents. Plain JSON-RPC over HTTP POST (MCP's Streamable HTTP
// transport, answering with JSON, no sessions). An agent links to a player with a code from the game,
// then buys carrots (paid over MPP, 1 cent per 100), enters races and reads results for that player.
import { Transport } from "mppx/server";
import { SILKS, ENTRY_FEE, levelFor } from "./data";
import type { Build } from "./engine";
import { creditCarrots, enter, getResult, loadPlayer, uidForPayId, withdraw } from "./game";
import { playerForToken, redeemLinkCode } from "./agents";
import { MAX_PACKS, chargeFor, cryptoOrder, linkOrder, linkPacksOn, mpp, mppMode } from "./mpp";
import { ENTRY_LOCK, LOBBY_TIME, getCard, getDraft, nowSec, schedule } from "./schedule";
import { Player, store } from "./store";
import { cardView, draftView, rules } from "./views";

type Rpc = { jsonrpc?: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> & { name?: string; arguments?: Record<string, unknown> } };
type RpcOut = Record<string, unknown>;

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const VERSION = "0.1.0";
const mcpTransport = Transport.mcp();

const INSTRUCTIONS = `Paddock Rush is a horse racing game where players build a horse and race other players' builds. A race's clock starts when its first horse enters, and the gates open ${Math.round(LOBBY_TIME / 60)} minutes later. Winners get trophies, xp and badges; carrots are never won and never cash out.
To act for a player, call link_player with the 6-character code they get from "Connect your agent" in the game. Keep the token it returns private and pass it as the token argument (or an Authorization: Bearer header).
buy_carrots costs 1 cent per 100 carrots, paid over MPP in stablecoin on Tempo; your MCP client needs an MPP wallet to pay it. A race entry costs ${ENTRY_FEE} carrots; guests start with 100 carrots, and signing in with Google on the site adds 1,000 more.`;

const tokenProp = { token: { type: "string", description: "The agent token from link_player. Can also be sent as an Authorization: Bearer header." } };

const TOOLS = [
  {
    name: "link_player",
    title: "Link to a player",
    description: "Link this agent to a Paddock Rush player using the 6-character code they got from \"Connect your agent\" in the game. Returns a private token for the other tools.",
    inputSchema: { type: "object", properties: { code: { type: "string", description: "The 6-character link code, e.g. K7P2QX." }, agent_name: { type: "string", description: "A name for this agent, shown to the player in the game." } }, required: ["code"] },
  },
  {
    name: "get_player",
    title: "Get the player",
    description: "The linked player's carrots, level, xp, trophies and whether they're entered in the next race.",
    inputSchema: { type: "object", properties: { ...tokenProp } },
  },
  {
    name: "get_next_race",
    title: "Get the next race",
    description: "The next race: distance, ground, weather, twist, when entries close (null until the first horse enters and starts the clock), who's entered, and the rules for a build. With the token it also shows the linked player's own three trait cards (every player is dealt a different hand, and one card is a prop the horse carries) and any streak: a horse that finishes top three keeps all its cards for the next race and adds a new one, until it finishes fourth or worse.",
    inputSchema: { type: "object", properties: { ...tokenProp } },
  },
  {
    name: "enter_race",
    title: "Enter the next race",
    description: `Enter (or change) the linked player's horse in the next race. Costs ${ENTRY_FEE} carrots. Stats start at ${rules.statBase}, go up to ${rules.statMax}, and up to ${rules.statPoints} points can be added in total.`,
    inputSchema: {
      type: "object",
      properties: {
        ...tokenProp,
        name: { type: "string", description: "Horse name, 2 to 24 letters, numbers or spaces." },
        grit: { type: "integer", minimum: rules.statBase, maximum: rules.statMax },
        whimsy: { type: "integer", minimum: rules.statBase, maximum: rules.statMax },
        spirit: { type: "integer", minimum: rules.statBase, maximum: rules.statMax },
        trait: { type: "string", description: "One of the linked player's three trait card ids from get_next_race (called with the token)." },
        style: { type: "string", enum: ["Front-runner", "Stalker", "Closer"] },
        plan: { type: "array", items: { type: "integer", enum: [1, 2, 3] }, minItems: 3, maxItems: 3, description: "Effort for each third of the race: 1 ease, 2 steady, 3 push." },
        silk: { type: "string", description: "Optional silk colour, #rrggbb." },
        trim: { type: "string", description: "Optional trim colour, #rrggbb." },
      },
      required: ["name", "grit", "whimsy", "spirit", "trait", "style", "plan"],
    },
  },
  {
    name: "withdraw_from_race",
    title: "Withdraw from the next race",
    description: "Take the linked player's horse out of the next race before entries close. The entry fee comes back.",
    inputSchema: { type: "object", properties: { ...tokenProp } },
  },
  {
    name: "get_results",
    title: "Get results",
    description: "The linked player's recent races (place, trophy, xp) and the top three of the last race.",
    inputSchema: { type: "object", properties: { ...tokenProp } },
  },
  {
    name: "buy_carrots",
    title: "Buy carrots",
    description: `Buy carrots for the linked player, or for any player by their public pay id. Two ways to pay, both over MPP: pay "crypto" (default) is 1 cent per 100 carrots in stablecoin on Tempo, packs 1 to ${MAX_PACKS}; pay "link" is one 50 cent pack of 5,000 carrots paid with a Shared Payment Token from a Link agent wallet (card, bank or Link balance), when the server has it on.`,
    inputSchema: { type: "object", properties: { ...tokenProp, pay: { type: "string", enum: ["crypto", "link"], default: "crypto" }, packs: { type: "integer", minimum: 1, maximum: MAX_PACKS, default: 1, description: "Only for pay crypto." }, to: { type: "string", description: "A player's public pay id, to buy for them without a token." } } },
    annotations: { openWorldHint: true },
  },
];

class ToolError extends Error {}

function bearer(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}

async function linked(args: Record<string, unknown>, req: Request): Promise<Player> {
  const p = await playerForToken(args.token ?? bearer(req));
  if (!p) throw new ToolError("This needs a linked player. Call link_player with the code from \"Connect your agent\" in the game, then pass the token.");
  return p;
}

function playerView(p: Player) {
  const xp = p.totals.xp ?? 0;
  const trophies = { gold: 0, silver: 0, bronze: 0 };
  for (const h of p.history) if (h.trophy) trophies[h.trophy]++;
  return {
    nickname: p.nickname, carrots: p.balance, payId: p.payId,
    level: levelFor(xp), xp, races: p.totals.races, wins: p.totals.wins, trophiesInRecentRaces: trophies,
    badges: (p.badges ?? []).map((b) => b.id),
  };
}

async function nextRace(p?: Player | null) {
  const uid = p?.uid;
  const sch = await schedule();
  const raceId = sch.lobby ?? sch.raceId + 1;
  const entries = sch.lobby !== null ? await store().getEntries(raceId) : [];
  const post = sch.lobby !== null ? sch.lobbyPost : null;
  return {
    raceId,
    card: cardView(getCard(raceId)),
    entriesOpen: sch.lobby !== null && sch.entriesOpen,
    entriesOpenAfterCurrentRace: sch.lobby === null,
    clockRunning: post !== null,
    entriesCloseInSeconds: post === null ? null : Math.max(0, Math.round(post - ENTRY_LOCK - nowSec())),
    postInSeconds: post === null ? null : Math.max(0, Math.round(post - nowSec())),
    entrants: entries.map((e) => ({ horse: e.name, owner: e.owner })),
    youAreEntered: uid ? entries.some((e) => e.uid === uid) : undefined,
    yourTraitCards: p ? draftView(getDraft(raceId, p.uid, p.streak?.cards)) : "Pass the token to see the linked player's own three trait cards.",
    yourStreak: p
      ? p.streak
        ? { races: p.streak.races, carriedCards: draftView(p.streak.cards), note: "The horse keeps these cards and adds the one you pick, while it finishes top three. Bots fill every race to five horses and count for places, but never win anything." }
        : null
      : undefined,
    buildRules: { statBase: rules.statBase, statMax: rules.statMax, statPoints: rules.statPoints, stats: rules.stats, styles: rules.styles, efforts: rules.efforts, entryFee: ENTRY_FEE },
  };
}

async function callTool(name: string, args: Record<string, unknown>, req: Request): Promise<unknown> {
  switch (name) {
    case "link_player": {
      try {
        const { token, player } = await redeemLinkCode(args.code, args.agent_name);
        return { token, player: playerView(player), note: "Keep this token private. The player can unlink this agent from the game at any time." };
      } catch (e) {
        throw new ToolError((e as Error).message);
      }
    }
    case "get_player":
      return playerView(await linked(args, req));
    case "get_next_race": {
      const p = await playerForToken(args.token ?? bearer(req));
      return nextRace(p);
    }
    case "enter_race": {
      const p = await linked(args, req);
      const sch = await schedule();
      if (sch.lobby === null || !sch.entriesOpen) throw new ToolError("Entries for the next race aren't open right now. Check get_next_race for when they open.");
      const silk = p.lastBuild?.silk ?? SILKS[0][0];
      const trim = p.lastBuild?.trim ?? SILKS[0][1];
      const build: Build = {
        name: String(args.name ?? ""),
        stats: { grit: Number(args.grit), whimsy: Number(args.whimsy), spirit: Number(args.spirit) },
        trait: args.trait as Build["trait"],
        style: args.style as Build["style"],
        plan: (Array.isArray(args.plan) ? args.plan.map(Number) : []) as Build["plan"],
        silk: typeof args.silk === "string" ? args.silk : silk,
        trim: typeof args.trim === "string" ? args.trim : trim,
        ...(p.lastBuild?.coat !== undefined ? { coat: p.lastBuild.coat } : {}),
      };
      try {
        const e = await enter(p, sch.lobby, build);
        return { entered: true, raceId: sch.lobby, horse: e.name, paid: e.fee, carrotsLeft: p.balance };
      } catch (err) {
        throw new ToolError((err as Error).message);
      }
    }
    case "withdraw_from_race": {
      const p = await linked(args, req);
      const sch = await schedule();
      if (sch.lobby === null) throw new ToolError("There's no race open for entries right now.");
      try {
        await withdraw(p, sch.lobby);
      } catch (err) {
        throw new ToolError((err as Error).message);
      }
      return { withdrawn: true, raceId: sch.lobby, carrots: p.balance };
    }
    case "get_results": {
      const p = await linked(args, req);
      const sch = await schedule();
      const r = await getResult(sch.lastFinished);
      const last = r
        ? { raceId: sch.lastFinished, name: getCard(sch.lastFinished).name, exhibition: r.exhibition, top3: r.res.order.slice(0, 3).map((lane, i) => ({ place: i + 1, horse: r.field[lane].name, owner: r.field[lane].owner })) }
        : null;
      return { recent: p.history.slice(0, 10), lastRace: last };
    }
  }
  throw new ToolError(`Unknown tool: ${name}`);
}

// buy_carrots is the one paid tool: its whole JSON-RPC message goes through the MPP handler, which answers
// an unpaid call with a payment-required error and attaches a receipt to a paid one.
async function buyCarrots(rpc: Rpc, args: Record<string, unknown>, req: Request): Promise<RpcOut> {
  const handlers = await mpp().catch(() => null);
  if (!handlers) return toolResult(rpc, "1 cent packs aren't set up on this server yet.", true);
  const pay = args.pay === "link" ? "link" : "crypto";
  if (pay === "link" && !linkPacksOn()) return toolResult(rpc, "Link packs aren't on yet. Use the 1 cent packs.", true);
  const order = pay === "link" ? linkOrder() : cryptoOrder(args.packs);
  if (!order) return toolResult(rpc, `packs must be a whole number from 1 to ${MAX_PACKS}.`, true);
  let uid: string | null = null;
  const tok = args.token ?? bearer(req);
  if (tok) uid = (await playerForToken(tok))?.uid ?? null;
  else if (typeof args.to === "string") uid = await uidForPayId(args.to);
  if (!uid) return toolResult(rpc, tok ? "That agent token isn't linked to a player any more." : "Pass a token from link_player, or a player's pay id as to.", true);

  const result = await chargeFor(handlers.mcp, pay)({ amount: order.amount, description: `Paddock Rush: ${order.carrots.toLocaleString("en-US")} carrots` })(rpc as never);
  if (result.status === 402) return result.challenge as unknown as RpcOut;
  const cred = mcpTransport.getCredential(rpc as never) as { challenge: { id: string } } | null;
  const credited = cred ? await creditCarrots(uid, order.carrots, `mpp:${cred.challenge.id}`, pay === "link" ? "mcp-link" : "mcp") : false;
  const p = await loadPlayer(uid);
  const data = { bought: credited ? order.carrots : 0, paid: `$${order.amount}`, network: pay === "link" ? "link" : mppMode(), player: p.nickname, carrots: p.balance };
  return result.withReceipt({ jsonrpc: "2.0", id: rpc.id ?? null, result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data } } as never) as unknown as RpcOut;
}

function toolResult(rpc: Rpc, data: unknown, isError = false): RpcOut {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return { jsonrpc: "2.0", id: rpc.id ?? null, result: { content: [{ type: "text", text }], ...(isError ? { isError: true } : typeof data === "object" ? { structuredContent: data } : {}) } };
}

const rpcError = (id: Rpc["id"], code: number, message: string): RpcOut => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleOne(rpc: Rpc, req: Request): Promise<RpcOut | null> {
  if (!rpc || typeof rpc !== "object" || typeof rpc.method !== "string") return rpcError(null, -32600, "Invalid request");
  const isNotification = rpc.id === undefined;
  switch (rpc.method) {
    case "initialize": {
      const asked = String(rpc.params?.protocolVersion ?? "");
      return {
        jsonrpc: "2.0", id: rpc.id ?? null,
        result: {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "paddock-rush", title: "Paddock Rush", version: VERSION },
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return isNotification ? null : { jsonrpc: "2.0", id: rpc.id ?? null, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id: rpc.id ?? null, result: { tools: TOOLS } };
    case "tools/call": {
      const name = String(rpc.params?.name ?? "");
      const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
      if (name === "buy_carrots") return buyCarrots(rpc, args, req);
      try {
        return toolResult(rpc, await callTool(name, args, req));
      } catch (e) {
        if (e instanceof ToolError) return toolResult(rpc, e.message, true);
        console.error("mcp tool failed", name, e);
        return toolResult(rpc, "Something went wrong on the server. Try again.", true);
      }
    }
  }
  if (isNotification) return null; // notifications/initialized and friends need no answer
  return rpcError(rpc.id, -32601, `Method not found: ${rpc.method}`);
}

export async function handleMcp(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleOne(m as Rpc, req)))).filter(Boolean);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handleOne(body as Rpc, req);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}
