import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { authUrl, googleReady } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  if (!googleReady()) return NextResponse.redirect(new URL("/?signin=unavailable", origin), 303);
  const state = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  (await cookies()).set("rg_oauth", `${state}.${nonce}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(authUrl(origin, state, nonce), 303);
}
