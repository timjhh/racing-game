import { NextResponse } from "next/server";
import { creditCarrots } from "@/lib/game";
import { webhookCredit } from "@/lib/payments";

export const dynamic = "force-dynamic";

// The test site and paddockrush.com share one Stripe account, so each webhook endpoint gets the other site's
// checkouts too. A checkout that sends its buyer back to another host isn't ours: say so with a 200, credit
// nothing, and Stripe stops retrying it. Nothing is trusted from an unchecked payload except the decision to ignore.
function otherSitesCheckout(payload: string, reqUrl: string) {
  try {
    const e = JSON.parse(payload) as { data?: { object?: { return_url?: string | null; success_url?: string | null } } };
    const back = e.data?.object?.return_url || e.data?.object?.success_url;
    if (!back) return false;
    return new URL(back).host !== new URL(reqUrl).host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const payload = await req.text();
  if (otherSitesCheckout(payload, req.url)) return NextResponse.json({ received: true, ignored: "another site's checkout" });
  let credit;
  try {
    credit = webhookCredit(payload, req.headers.get("stripe-signature"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  if (credit) await creditCarrots(credit.uid, credit.carrots, credit.key, "card");
  return NextResponse.json({ received: true });
}
