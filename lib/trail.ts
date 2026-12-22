// A short trail of errors kept in the game's own database, so an outage a player reports can be traced
// afterwards even without access to the host's logs. Each line is trimmed and holds no player ids.
import { store } from "./store";

export async function logError(where: string, err: unknown) {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const line = `${where} · ${msg}`.replace(/\s+/g, " ").slice(0, 300);
  console.error("[trail]", line);
  try {
    await store().addLog(line);
  } catch {
    // The database itself may be the thing that's down; the console line above still reaches the host's logs.
  }
}
