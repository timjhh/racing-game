import { NextResponse } from "next/server";
import { currentUid, loadPlayer } from "@/lib/game";
import { agentList, newLinkCode, unlinkAgent } from "@/lib/agents";

export const dynamic = "force-dynamic";

// The browser side of linking an AI agent: get a link code, or unlink an agent.
export async function POST(req: Request) {
  const p = await loadPlayer(await currentUid());
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string };
  try {
    if (body.action === "code") {
      const c = await newLinkCode(p);
      return NextResponse.json({ ok: true, code: c.code, expires: c.expires, mcpUrl: `${new URL(req.url).origin}/api/mcp` });
    }
    if (body.action === "unlink") {
      await unlinkAgent(p, String(body.id ?? ""));
      return NextResponse.json({ ok: true, agents: agentList(p) });
    }
    throw new Error("Unknown action.");
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
