import { NextResponse } from "next/server";
import { creditCarrots } from "@/lib/game";
import { paidCardSession } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Stripe sends the buyer back here. The webhook credits too; whichever lands first wins and the other is a no-op.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("session_id") ?? "";
  let result = "pending";
  try {
    const credit = await paidCardSession(id);
    if (credit) {
      await creditCarrots(credit.uid, credit.carrots, credit.key, "card");
      result = "done";
    }
  } catch {
    result = "pending";
  }
  return NextResponse.redirect(new URL(`/?buy=${result}`, url.origin), 303);
}
