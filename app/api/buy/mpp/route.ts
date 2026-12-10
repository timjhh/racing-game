import { Credential } from "mppx";
import { creditCarrots, uidForPayId } from "@/lib/game";
import { chargeFor, cryptoOrder, linkOrder, linkPacksOn, mpp } from "@/lib/mpp";

export const dynamic = "force-dynamic";

// A short, safe reason the payment setup failed: Stripe's error type and code, or the first words of the message
// with anything that looks like a key or address taken out.
function setupProblem(e: unknown) {
  const x = e as { type?: string; code?: string; statusCode?: number; message?: string };
  const msg = String(x?.message ?? e)
    .replace(/\b(sk|rk|pk|whsec)_[A-Za-z0-9_*]+/g, "[key]")
    .replace(/0x[0-9a-fA-F]{6,}/g, "[address]")
    .replace(/https?:\/\/\S+/g, "[url]")
    .slice(0, 160);
  return [x?.type, x?.code, x?.statusCode, msg].filter(Boolean).join(" · ");
}

// 1 cent packs over MPP. Any MPP client (the game's own wallet, an agent, `npx mppx`) can buy carrots for a
// player by their public pay id: GET /api/buy/mpp?to=<payId>&packs=<1-100>. Unpaid requests get a 402.
// With pay=link it's one 50 cent pack (5,000 carrots) paid with a Link Shared Payment Token instead.
async function handle(req: Request) {
  let why = "";
  const handler = await mpp().catch((e) => {
    why = setupProblem(e);
    return null;
  });
  if (!handler) return Response.json({ error: "1 cent packs aren't set up yet.", ...(why && { why }) }, { status: 503 });
  const q = new URL(req.url).searchParams;
  const pay = q.get("pay") === "link" ? "link" : "crypto";
  if (pay === "link" && !linkPacksOn()) return Response.json({ error: "Link packs aren't on yet. Use the 1 cent packs." }, { status: 503 });
  const order = pay === "link" ? linkOrder() : cryptoOrder(q.get("packs"));
  if (!order) return Response.json({ error: "packs must be a whole number from 1 to 100." }, { status: 400 });
  const to = q.get("to") ?? "";
  const uid = await uidForPayId(to);
  if (!uid) return Response.json({ error: "Unknown player. Use the pay id shown in the carrot shop." }, { status: 404 });

  const result = await chargeFor(handler.http, pay)({ amount: order.amount, description: `Paddock Rush: ${order.carrots.toLocaleString("en-US")} carrots` })(req);
  if (result.status === 402) return result.challenge;

  const challengeId = Credential.fromRequest(req).challenge.id;
  const credited = await creditCarrots(uid, order.carrots, `mpp:${challengeId}`, pay === "link" ? "mpp-link" : "mpp");
  return result.withReceipt(Response.json({ ok: true, carrots: credited ? order.carrots : 0, to }));
}

export const GET = handle;
export const POST = handle;
