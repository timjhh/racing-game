import { NextResponse } from "next/server";
import { buyCosmetic, currentUid, loadPlayer, wearCosmetic } from "@/lib/game";
import { COSMETICS, CosmeticSlot } from "@/lib/data";

export const dynamic = "force-dynamic";

// The tack shop: buy a cosmetic with carrots, or change what your horse wears.
export async function POST(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; slot?: string };
  try {
    if (body.action === "buy") await buyCosmetic(p, String(body.id ?? ""));
    else if (body.action === "wear") {
      const slot = body.slot as CosmeticSlot;
      if (!["hat", "mane", "cloth", "breed"].includes(slot)) throw new Error("Unknown slot.");
      const id = body.id ? String(body.id) : null;
      if (id && COSMETICS[id]?.slot !== slot) throw new Error("That doesn't go there.");
      await wearCosmetic(p, slot, id);
    } else throw new Error("Unknown action.");
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, balance: p.balance, owned: p.owned ?? [], look: p.look ?? {} });
}
