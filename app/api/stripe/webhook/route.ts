import { NextResponse } from "next/server";
import { creditCarrots } from "@/lib/game";
import { webhookCredit } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const payload = await req.text();
  let credit;
  try {
    credit = webhookCredit(payload, req.headers.get("stripe-signature"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  if (credit) await creditCarrots(credit.uid, credit.carrots, credit.key, "card");
  return NextResponse.json({ received: true });
}
