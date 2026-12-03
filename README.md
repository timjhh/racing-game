# Paddock Rush (working name)

A multiplayer horse racing skill contest. A race goes off every 15 minutes. Players "pony up" an entry fee, build a horse for that race (name, silks, 100 stat points, one of three trait cards, running style, pace plan), wait in the lobby, then watch the race live with a shared chat.

**Play chips only.** No real payments are wired up.

## How a race works

- **Schedule:** races post on the quarter hour (UTC-aligned). The track is live for 200 seconds after post. The lobby for the next race opens as soon as the live race finishes; entries lock 15 seconds before post.
- **Card:** each race has a distance (1200 to 2400m), going (firm to heavy), weather and a twist, plus three trait cards that every entrant chooses from. Cards come from a seeded HMAC of the race number, so every server instance agrees.
- **Builds:** five stats (speed, stamina, acceleration, grit, handling), each 30 to 90, with the same 100-point budget for everyone. Style and a three-part pace plan (Ease, Steady, Push) trade speed against energy.
- **No luck in the race:** `lib/engine.ts` rolls no dice. The same field on the same card always finishes the same way. Horses interact (slipstreaming, leading, position-based traits). Dead heats go to the earlier entry.
- **Prizes:** fixed before entries open (400 / 200 / 100 chips for an entry of 100). Players race each other, never the house. With fewer than 3 entrants the race runs as an exhibition with house pacers and fees are refunded.
- **Practice gallop:** the builder runs the engine in the browser to show a solo time on the race's conditions.
- **Fairness:** builds stay hidden until the gates open, and the race data endpoint refuses to serve a race before post time.

## Code map

- `lib/data.ts`: stats, traits, twists, weather, prizes and fees.
- `lib/engine.ts`: race cards, build validation, the deterministic simulation, house pacers.
- `lib/schedule.ts`: the race clock and seeds.
- `lib/game.ts`: players, entering and withdrawing, results, settlement, chat announcements.
- `lib/store.ts`: storage. Upstash Redis (or Vercel KV) when env vars are set, in-memory otherwise.
- `app/api/*`: `state`, `race/[id]`, `enter` (POST to enter or update, DELETE to withdraw), `chat`, `me` (nickname), `allowance` (500 free chips when broke, hourly).
- `components/*`: track view, pony-up screen and lobby, chat, record, leaderboard.
- `scripts/sim-check.ts`: balance check (`npm run sim`).

## Run locally

```
npm install
npm run dev
```

For a quick test cycle, set `RACE_INTERVAL_SECONDS=300` to race every 5 minutes.

## Deploy to Vercel

1. Push this folder to a GitHub repo and import it in Vercel.
2. Add a Redis store from the Vercel Marketplace (Upstash). It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Without it, each serverless instance keeps its own players and chat.
3. Set `RACE_SECRET` to a long random string.

## Before real money

Paid-entry skill contests are legal in most US states but not all. Check state exclusions (several states restrict or ban paid skill contests), prize registration or bonding rules, age and identity checks, tax reporting for winners, and Stripe's rules for skill-game merchants before charging real entry fees.
