import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { setUid } from "@/lib/game";

export const dynamic = "force-dynamic";

// Signing out leaves this browser on a fresh guest player; the signed-in player stays with the Google account.
export async function POST() {
  await setUid(randomUUID());
  return NextResponse.json({ ok: true });
}
