import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { createCardCheckout, createEmbeddedCheckout, paymentsConfig } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Starts a Stripe Checkout for the 50 cent pack (5,000 carrots). Link and cards are offered there.
// With a publishable key set, the form opens inside the game (embedded Checkout); otherwise on Stripe's own page.
export async function POST(req: Request) {
  const cfg = paymentsConfig();
  if (!cfg.card) return NextResponse.json({ ok: false, error: "Carrot packs aren't set up yet." }, { status: 503 });
  const uid = await currentUid();
  await loadPlayer(uid);
  const origin = new URL(req.url).origin;
  try {
    if (cfg.publishableKey) {
      try {
        const { id, clientSecret } = await createEmbeddedCheckout(uid, origin);
        return NextResponse.json({ ok: true, embedded: true, id, clientSecret });
      } catch (e) {
        console.error("Embedded checkout failed, falling back to Stripe's page:", (e as Error).message);
      }
    }
    const url = await createCardCheckout(uid, origin);
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}
