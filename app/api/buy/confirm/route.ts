import { NextResponse } from "next/server";
import { creditCarrots } from "@/lib/game";
import { paidCardSession } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Called by the in-game checkout once Stripe says the payment went through. It checks the session with Stripe
// before crediting, so the browser's word alone credits nothing. The webhook and the return page credit too;
// whichever lands first wins and the rest are no-ops.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { session_id?: string };
  const id = typeof body.session_id === "string" ? body.session_id : "";
  try {
    const credit = await paidCardSession(id);
    if (!credit) return NextResponse.json({ ok: false, pending: true });
    await creditCarrots(credit.uid, credit.carrots, credit.key, "card");
    return NextResponse.json({ ok: true, carrots: credit.carrots });
  } catch {
    return NextResponse.json({ ok: false, pending: true });
  }
}
