// Which site this build is for. The main branch deploys to paddockrush.com and sets "main" in site.json;
// branches deploy to the test site. Stripe provisioning can only pass secrets from resources in live mode,
// not plain settings, so the site's defaults live here. An env var, where one is set, still wins.
import site from "../site.json";

export const SITE: "main" | "test" = site.site === "main" ? "main" : "test";
export const isMainSite = SITE === "main";

/** Agents can pay for a 50 cent Link pack with a Link wallet (Shared Payment Tokens). On for the test site only, for now. */
export const LINK_PACKS_FOR_AGENTS = !isMainSite;

/** The one address Google sign-in is registered for on each site. Sign-ins started anywhere else (the Vercel
 *  project's own vercel.app address, a deployment's address, www) move here first, because Google refuses a
 *  callback address it doesn't know. SITE_HOST overrides it. */
export const SITE_HOST = process.env.SITE_HOST || (isMainSite ? "paddockrush.com" : "racing-game-test.vercel.app");
