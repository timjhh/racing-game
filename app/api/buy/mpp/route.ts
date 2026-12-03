import { Credential } from "mppx";
import { creditCarrots, uidForPayId } from "@/lib/game";
import { CRYPTO_PACK, mpp } from "@/lib/mpp";

export const dynamic = "force-dynamic";

// The 1 cent pack over MPP. Any MPP client (a wallet, an agent, `npx mppx`) can buy 100 carrots for a
// player by their public pay id: GET /api/buy/mpp?to=<payId>. Unpaid requests get a 402 with the price.
async function handle(req: Request) {
  const handler = await mpp().catch(() => null);
  if (!handler) return Response.json({ error: "The 1 cent pack isn't set up yet." }, { status: 503 });
  const to = new URL(req.url).searchParams.get("to") ?? "";
  const uid = await uidForPayId(to);
  if (!uid) return Response.json({ error: "Unknown player. Use the pay id shown in the carrot shop." }, { status: 404 });

  const result = await handler.charge({ amount: CRYPTO_PACK.amount, description: `Paddock Rush: ${CRYPTO_PACK.carrots} carrots` })(req);
  if (result.status === 402) return result.challenge;

  const challengeId = Credential.fromRequest(req).challenge.id;
  const credited = await creditCarrots(uid, CRYPTO_PACK.carrots, `mpp:${challengeId}`, "mpp");
  return result.withReceipt(Response.json({ ok: true, carrots: credited ? CRYPTO_PACK.carrots : 0, to }));
}

export const GET = handle;
export const POST = handle;
