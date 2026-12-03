import { NextResponse } from "next/server";
import { announce, currentUid, loadPlayer } from "@/lib/game";
import { nowSec } from "@/lib/schedule";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await announce();
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
  return NextResponse.json({ messages: await store().getChat(after) });
}

export async function POST(req: Request) {
  const uid = await currentUid();
  const p = await loadPlayer(uid);
  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const text = String(body.text ?? "").replace(/\s+/g, " ").trim().slice(0, 280);
  if (!text) return NextResponse.json({ ok: false, error: "Say something first." }, { status: 400 });
  const now = nowSec();
  if (now - p.lastChatAt < 1.5) return NextResponse.json({ ok: false, error: "Slow down a little." }, { status: 429 });
  p.lastChatAt = now;
  await store().savePlayer(p);
  const msg = await store().addChat({ nickname: p.nickname, text, at: now, kind: "user" });
  return NextResponse.json({ ok: true, message: msg });
}
