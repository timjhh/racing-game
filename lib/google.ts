// Sign in with Google, so a player's carrots, badges and progress follow them to any device.
// Uses Google's OpenID Connect ID-token flow, which needs only the OAuth client ID (not a secret):
// Google sends a signed ID token back to the browser, and the server checks its signature against
// Google's published keys. The client ID isn't secret; GOOGLE_CLIENT_ID overrides the test default.
import { createHash, createPublicKey, verify } from "crypto";

const TEST_CLIENT_ID = "873841809516-3p5sanqmdole8i2k42c91oha6dvvi5o9.apps.googleusercontent.com";
export const clientId = () => process.env.GOOGLE_CLIENT_ID || TEST_CLIENT_ID;
export const googleReady = () => !!clientId();
export const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`;
export const nonceHash = (nonce: string) => createHash("sha256").update(nonce).digest("base64url");

/** With a client secret set (GOOGLE_CLIENT_SECRET in Vercel), the server trades a code for the token;
 *  without one, Google hands the ID token to the browser. Both land on the same callback address. */
export const useCodeFlow = () => !!process.env.GOOGLE_CLIENT_SECRET;

export function authUrl(origin: string, state: string, nonce: string) {
  const q = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(origin),
    response_type: useCodeFlow() ? "code" : "id_token",
    scope: "openid email profile",
    state,
    nonce: nonceHash(nonce),
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
let keys: { at: number; list: Jwk[] } | null = null;
async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && keys && Date.now() - keys.at < 3600_000) return keys.list;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", { cache: "no-store" });
  if (!res.ok) throw new Error("Couldn't load Google's keys.");
  const json = (await res.json()) as { keys: Jwk[] };
  keys = { at: Date.now(), list: json.keys };
  return json.keys;
}

/** Checks an ID token from the browser: Google's signature, our client ID, issuer, expiry and nonce. */
export async function verifyIdToken(token: string, nonce: string): Promise<{ sub: string; email?: string; name?: string }> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Bad token.");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as { alg: string; kid: string };
  if (header.alg !== "RS256") throw new Error("Bad algorithm.");
  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Unknown key.");
  const key = createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: "jwk" });
  const ok = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], "base64url"));
  if (!ok) throw new Error("Bad signature.");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString()) as {
    aud: string; iss: string; sub: string; exp: number; nonce?: string; email?: string; email_verified?: boolean; name?: string;
  };
  if (claims.aud !== clientId()) throw new Error("Wrong audience.");
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Wrong issuer.");
  if (claims.exp * 1000 < Date.now()) throw new Error("Expired.");
  if (!claims.nonce || claims.nonce !== nonceHash(nonce)) throw new Error("Wrong nonce.");
  return { sub: claims.sub, email: claims.email_verified ? claims.email : undefined, name: claims.name };
}

/** Code flow: trades the code for an ID token straight from Google, then runs the same checks. */
export async function exchange(code: string, origin: string, nonce: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const json = (await res.json()) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new Error(json.error ?? "Google sign-in failed.");
  return verifyIdToken(json.id_token, nonce);
}
