"use client";
import { useEffect } from "react";
import { reportClientError } from "@/components/Safe";

// Shown if the whole page crashes. Reports what broke, then lets the player reload.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError("page", error), [error]);
  return (
    <div className="loader" role="alert">
      <div className="loader-text">The track hit a snag.</div>
      <p className="muted small">It&apos;s been reported. Reloading usually gets you back in.</p>
      <button className="primary" onClick={() => (reset(), window.location.reload())}>Reload</button>
    </div>
  );
}
