import { NextResponse } from "next/server";
import { logError } from "@/lib/trail";

export const dynamic = "force-dynamic";

// The page reports its own crashes here (what broke and where), so they show up in the trail.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { where?: unknown; message?: unknown };
  const where = String(body.where ?? "page").slice(0, 60);
  const message = String(body.message ?? "unknown").slice(0, 240);
  await logError(`browser ${where}`, message);
  return NextResponse.json({ ok: true });
}
