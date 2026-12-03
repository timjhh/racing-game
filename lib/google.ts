// Sign in with Google, so a player's carrots, badges and progress follow them to any device.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from a Google Cloud OAuth client (type: Web application).
export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`;

export function authUrl(origin: string, state: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Trades the code for the signed-in Google account. The id token comes straight from Google over TLS. */
export async function exchange(code: string, origin: string): Promise<{ sub: string; email?: string; name?: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const json = (await res.json()) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new Error(json.error ?? "Google sign-in failed.");
  const claims = JSON.parse(Buffer.from(json.id_token.split(".")[1], "base64url").toString()) as {
    aud: string; iss: string; sub: string; exp: number; email?: string; email_verified?: boolean; name?: string;
  };
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error("Wrong audience.");
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Wrong issuer.");
  if (claims.exp * 1000 < Date.now()) throw new Error("Expired.");
  return { sub: claims.sub, email: claims.email_verified ? claims.email : undefined, name: claims.name };
}
