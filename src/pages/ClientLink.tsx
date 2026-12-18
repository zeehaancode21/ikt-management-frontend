// src/pages/ClientLink.tsx
//
// Short client link:  /client?link=TOKEN
//
// Shows exactly what /share/TOKEN shows (same live page, same data, no login), so a client can be
// given a shorter link. Nothing new is needed on the backend: it uses the same public endpoint.
//
//   /client?link=TOKEN                 -> project share  (same as /share/TOKEN)
//   /client?rfi=TOKEN                  -> RFI share      (same as /share/rfi/TOKEN)
//   /client?link=https://.../share/TOKEN or .../share/rfi/TOKEN also work (the token is picked out)
//   /client                            -> the built-in client link (DEFAULT_CLIENT_TOKEN below)
//
// Registered OUTSIDE <RequireAuth> in App.tsx, like the /share routes. The two pages are loaded
// only when needed, so this adds almost nothing to the app.

import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";

const SharedView = lazy(() => import("./Sharedview"));
const RfiSharedView = lazy(() => import("./RfiSharedView"));

// Opened with no link at all (just /client), this link is shown. Change it here, or set
// VITE_CLIENT_SHARE_TOKEN in your .env (add "rfi:" in front of the token for an RFI link).
const DEFAULT_CLIENT_TOKEN =
  (import.meta.env.VITE_CLIENT_SHARE_TOKEN as string | undefined)?.trim() || "Z8VdUTiKWtlCFJgD7rrBt7EYIxlDiFEv";

const TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

/** Accepts a bare token or a full /share/... URL and returns the token (and whether it is an RFI link). */
function parseLink(value: string): { token: string; rfi: boolean } {
  const v = value.trim();
  let path = v;
  try {
    path = new URL(v).pathname;
  } catch {
    /* not a URL: treat it as a bare token or a path */
  }
  const parts = path.split("/").filter(Boolean);
  return { token: parts[parts.length - 1] ?? "", rfi: parts.includes("rfi") };
}

export default function ClientLink() {
  const [params] = useSearchParams();
  const rfiParam = params.get("rfi");
  const linkParam = params.get("link") ?? params.get("token") ?? "";

  const hasLink = !!(rfiParam || linkParam.trim());
  const fallback = DEFAULT_CLIENT_TOKEN.startsWith("rfi:")
    ? { token: DEFAULT_CLIENT_TOKEN.slice(4), rfi: true }
    : { token: DEFAULT_CLIENT_TOKEN, rfi: false };
  const parsed = rfiParam ? { ...parseLink(rfiParam), rfi: true } : hasLink ? parseLink(linkParam) : fallback;

  if (!TOKEN_RE.test(parsed.token)) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>This link isn't valid</h1>
          <p style={{ opacity: 0.7 }}>Please check that you copied the whole link, or ask us for a new one.</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={null}>
      {parsed.rfi ? (
        <RfiSharedView key={`rfi-${parsed.token}`} token={parsed.token} />
      ) : (
        <SharedView key={`project-${parsed.token}`} token={parsed.token} />
      )}
    </Suspense>
  );
}