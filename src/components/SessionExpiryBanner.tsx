import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";

const WARN_MS = 15 * 60 * 1000;

/** Reads the expiry time (ms) from the login token. Display only; the server still decides. */
function expiryOf(token: string | null): number | null {
  try {
    const part = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Warns before the login runs out, so nobody loses a half-filled form. */
export function SessionExpiryBanner() {
  const { token, logout } = useAuth();
  const [now, setNow] = useState(Date.now());
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 20_000);
    // Timers are throttled in background tabs and during sleep, so re-check on return.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const expiresAt = expiryOf(token);
  if (expiresAt === null || expiresAt - now > WARN_MS) return null;
  const minutes = Math.ceil((expiresAt - now) / 60_000);

  const signInAgain = () => {
    if (!confirming) return setConfirming(true);
    try {
      sessionStorage.setItem("return-to", window.location.pathname + window.location.search);
    } catch {
      /* storage blocked */
    }
    logout();
  };

  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-3 py-1.5 text-center text-xs font-semibold text-amber-900 dark:bg-amber-900/80 dark:text-amber-100">
      <span>
        {minutes > 0
          ? `Your session ends in ${minutes} min. Save your work, then sign in again.`
          : "Your session has ended. Copy any unsaved text before signing in again."}
      </span>
      <button type="button" onClick={signInAgain} className="rounded border border-current px-2 py-0.5 text-[11px] font-bold">
        {confirming ? "Unsaved changes will be lost. Continue?" : "Sign in again"}
      </button>
    </div>
  );
}