import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { createCardCheckout, paymentsConfig } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Starts a Stripe Checkout for the 50 cent pack (5,000 carrots). Link and cards are offered there.
export async function POST(req: Request) {
  if (!paymentsConfig().card) return NextResponse.json({ ok: false, error: "Carrot packs aren't set up yet." }, { status: 503 });
  const uid = await currentUid();
  await loadPlayer(uid);
  try {
    const url = await createCardCheckout(uid, new URL(req.url).origin);
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}
