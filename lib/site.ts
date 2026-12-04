// Which site this build is for. The main branch deploys to paddockrush.com and sets "main" in site.json;
// branches deploy to the test site. Stripe provisioning can only pass secrets from resources in live mode,
// not plain settings, so the site's defaults live here. An env var, where one is set, still wins.
import site from "../site.json";

export const SITE: "main" | "test" = site.site === "main" ? "main" : "test";
export const isMainSite = SITE === "main";
