import { Credential } from "mppx";
import { creditCarrots, uidForPayId } from "@/lib/game";
import { cryptoOrder, mpp } from "@/lib/mpp";

export const dynamic = "force-dynamic";

// 1 cent packs over MPP. Any MPP client (the game's own wallet, an agent, `npx mppx`) can buy carrots for a
// player by their public pay id: GET /api/buy/mpp?to=<payId>&packs=<1-100>. Unpaid requests get a 402.
async function handle(req: Request) {
  const handler = await mpp().catch(() => null);
  if (!handler) return Response.json({ error: "1 cent packs aren't set up yet." }, { status: 503 });
  const q = new URL(req.url).searchParams;
  const order = cryptoOrder(q.get("packs"));
  if (!order) return Response.json({ error: "packs must be a whole number from 1 to 100." }, { status: 400 });
  const to = q.get("to") ?? "";
  const uid = await uidForPayId(to);
  if (!uid) return Response.json({ error: "Unknown player. Use the pay id shown in the carrot shop." }, { status: 404 });

  const result = await handler.http.charge({ amount: order.amount, description: `Paddock Rush: ${order.carrots.toLocaleString("en-US")} carrots` })(req);
  if (result.status === 402) return result.challenge;

  const challengeId = Credential.fromRequest(req).challenge.id;
  const credited = await creditCarrots(uid, order.carrots, `mpp:${challengeId}`, "mpp");
  return result.withReceipt(Response.json({ ok: true, carrots: credited ? order.carrots : 0, to }));
}

export const GET = handle;
export const POST = handle;
