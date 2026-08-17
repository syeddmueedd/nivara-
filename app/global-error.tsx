"use client";

import { useEffect } from "react";

/**
 * The last-resort boundary: only fires when the root layout itself throws,
 * which `app/error.tsx` cannot catch (it renders *inside* that layout). Rare
 * in practice — the root layout has no data fetching — but Next.js requires
 * this file for full error coverage, and it must render its own complete
 * `<html>`/`<body>` since it replaces the root layout that just failed.
 *
 * Deliberately minimal and dependency-free: importing app components here
 * would defeat the point of a fallback for "the app shell itself broke".
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("NIVARA root layout error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
          background: "#f8fafc",
          color: "#0f172a",
        }}
      >
        <div
          style={{
            maxWidth: "28rem",
            padding: "2rem",
            textAlign: "center",
          }}
        >
          <p
            style={{
              fontFamily: "ui-monospace, monospace",
              fontSize: "0.75rem",
              letterSpacing: "0.05em",
              textTransform: "uppercase",
              color: "#be123c",
            }}
          >
            NIVARA
          </p>
          <h1 style={{ marginTop: "0.75rem", fontSize: "1.5rem", fontWeight: 600 }}>
            The app failed to load
          </h1>
          <p role="alert" style={{ marginTop: "0.75rem", fontSize: "0.9rem", lineHeight: 1.6 }}>
            Something went wrong before the page could render. Reloading
            usually fixes this.
          </p>
          {error.digest && (
            <p style={{ marginTop: "1rem", fontFamily: "ui-monospace, monospace", fontSize: "0.75rem", color: "#64748b" }}>
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              borderRadius: "0.75rem",
              background: "#0891b2",
              color: "#ffffff",
              fontWeight: 600,
              fontSize: "0.875rem",
              padding: "0.625rem 1.25rem",
              border: "none",
              cursor: "pointer",
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
