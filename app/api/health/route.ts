import { NextResponse } from "next/server";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

// Is the database answering, and what went wrong lately. Used to trace outages players report.
export async function GET() {
  const t0 = Date.now();
  try {
    const logs = await store().getLogs(40);
    return NextResponse.json({
      ok: true,
      dbMs: Date.now() - t0,
      recentErrors: logs.map((l) => ({ at: new Date(l.at * 1000).toISOString(), text: l.text })),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, dbMs: Date.now() - t0, error: e instanceof Error ? e.message.slice(0, 200) : "unknown" }, { status: 503 });
  }
}
