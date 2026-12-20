import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { authUrl, googleReady } from "@/lib/google";
import { SITE_HOST } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  // Start every sign-in on the site's own address, so Google sends the player back to one it knows.
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (!local && url.host !== SITE_HOST) return NextResponse.redirect(`https://${SITE_HOST}/api/auth/google`, 307);
  const origin = url.origin;
  if (!googleReady()) return NextResponse.redirect(new URL("/?signin=unavailable", origin), 303);
  const state = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  (await cookies()).set("rg_oauth", `${state}.${nonce}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(authUrl(origin, state, nonce), 303);
}
