"use client";
import { useEffect } from "react";

// Last resort if even the page layout fails.
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => {
    fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ where: "layout", message: `${error.name}: ${error.message}` }), keepalive: true }).catch(() => {});
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", height: "100vh", margin: 0, background: "#fde9c9" }}>
        <div style={{ textAlign: "center" }}>
          <p>The track hit a snag. It&apos;s been reported.</p>
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>
      </body>
    </html>
  );
}
