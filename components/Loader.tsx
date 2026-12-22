"use client";
// Loading screen: a horse gallops along a little track while the fonts and first race state arrive.
import HorseArt from "./HorseArt";

export default function Loader({ leaving = false, trouble = false }: { leaving?: boolean; trouble?: boolean }) {
  return (
    <div className={`loader ${leaving ? "leaving" : ""}`} role="status" aria-live="polite">
      <div className="loader-track">
        <div className="loader-runner">
          <HorseArt silk="#ff6b6b" trim="#ffd166" name="Loading" running size={130} />
        </div>
        <div className="loader-dust" />
      </div>
      <div className="loader-text">{trouble ? "Having trouble reaching the track. Still trying…" : "Opening the gates…"}</div>
    </div>
  );
}
