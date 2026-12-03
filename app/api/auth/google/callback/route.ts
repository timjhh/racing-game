import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { currentUid, loadPlayer, setUid } from "@/lib/game";
import { verifyIdToken } from "@/lib/google";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

// Google sends the ID token back in the address's #fragment, which only the browser can see. This
// page reads it and hands it to the POST below on the same site, so the sign-in cookies come along.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signing in…</title></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#cfe8d0;color:#3b2a1a"><p>Signing you in…</p>
<script>
(function(){
  var h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
  var t = h.get("id_token"), s = h.get("state");
  if (!t || !s) { location.replace("/?signin=failed"); return; }
  fetch(location.pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_token: t, state: s }), credentials: "same-origin" })
    .then(function(r){ return r.json(); })
    .then(function(j){ location.replace(j.ok ? "/?signin=done" : "/?signin=failed"); })
    .catch(function(){ location.replace("/?signin=failed"); });
})();
</script></body></html>`;

export async function GET() {
  return new NextResponse(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

// First sign-in ties this browser's player to the Google account. Later sign-ins, on any device,
// switch the browser to that player.
export async function POST(req: Request) {
  const jar = await cookies();
  const saved = jar.get("rg_oauth")?.value ?? "";
  jar.delete("rg_oauth");
  const [want, nonce] = saved.split(".");
  let body: { id_token?: unknown; state?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!want || !nonce || body.state !== want || typeof body.id_token !== "string") return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const g = await verifyIdToken(body.id_token, nonce);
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
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
