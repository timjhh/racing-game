"use client";
import { GameState } from "./types";

// Shown when a player runs out of carrots, or a guest tries to change their name.
export default function SignupDialog({ state, reason, onClose }: { state: GameState; reason: "carrots" | "name"; onClose: () => void }) {
  const guest = !state.player.google;
  const bonus = state.player.signupCarrots;
  const canSignIn = guest && state.payments.google;
  const title = reason === "name" ? "Sign up to pick your name" : guest ? "Sign up for more carrots" : "You're out of carrots";
  const text =
    reason === "name"
      ? `Guests race as ${state.player.nickname}. Sign in with Google to choose your own name${bonus ? ` and get ${bonus.toLocaleString()} free carrots` : ""}.`
      : guest
        ? `You've used your guest carrots. Sign in with Google${bonus ? ` and get ${bonus.toLocaleString()} more carrots for free` : " to keep your progress"}, or buy a carrot pack.`
        : "Grab a carrot pack to enter your next race.";
  return (
    <div className="dialog-back" role="presentation" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-emoji">🥕</div>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="row center">
          {canSignIn && <a className="button primary" href="/api/auth/google">Sign in with Google</a>}
          {reason === "carrots" && <a className={canSignIn ? "button" : "button primary"} href="#carrots" onClick={onClose}>Buy carrots</a>}
          <button className="ghost" onClick={onClose}>Not now</button>
        </div>
      </div>
    </div>
  );
}
