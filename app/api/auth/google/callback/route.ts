import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { currentUid, loadPlayer, setUid } from "@/lib/game";
import { exchange } from "@/lib/google";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

// First sign-in ties this browser's player to the Google account. Later sign-ins, on any device,
// switch the browser to that player.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const want = jar.get("rg_oauth")?.value;
  jar.delete("rg_oauth");
  const code = url.searchParams.get("code");
  if (!want || url.searchParams.get("state") !== want || !code) return NextResponse.redirect(new URL("/?signin=failed", url.origin), 303);
  try {
    const g = await exchange(code, url.origin);
    const s = store();
    const key = `google:${g.sub}`;
    const cookieUid = await currentUid();
    let uid = cookieUid;
    // A browser already signed in to a different Google account starts that account on a fresh player.
    const here = await s.getPlayer(uid);
    if (here?.google && here.google.sub !== g.sub) uid = randomUUID();
    const claimed = await s.claimLink(key, uid);
    const owner = claimed ? uid : await s.getLink(key);
    if (!owner) throw new Error("No player.");
    if (owner !== cookieUid) await setUid(owner);
    const p = await loadPlayer(owner);
    p.google = { sub: g.sub, email: g.email, name: g.name };
    await s.savePlayer(p);
    return NextResponse.redirect(new URL("/?signin=done", url.origin), 303);
  } catch {
    return NextResponse.redirect(new URL("/?signin=failed", url.origin), 303);
  }
}
