/**
 * The one place that decides which backend the portal talks to.
 * A production build without VITE_API_BASE_URL is a deployment mistake, so it fails loudly
 * instead of calling localhost from a client's browser.
 */
const raw = import.meta.env.VITE_API_BASE_URL as string | undefined;

if (!raw && import.meta.env.PROD) {
  throw new Error("VITE_API_BASE_URL is not set. Add it to your hosting environment before building.");
}

export const API_BASE_URL: string = (raw || "http://localhost:8080").replace(/\/+$/, "");

/**
 * The share link shown on the "Client" tab. It is the token at the end of your client link,
 * e.g. https://ikt-management-frontend.vercel.app/share/<TOKEN>.
 * Set VITE_CLIENT_SHARE_TOKEN in your hosting settings to change it without editing code.
 * Set it to "none" to turn the fixed link off (the tab then shows the last link opened on the device).
 */
const DEFAULT_CLIENT_SHARE_TOKEN = "xWyIb9tfqxRKz4CSWk6mmn5872vo20ot";
const rawToken = (import.meta.env.VITE_CLIENT_SHARE_TOKEN as string | undefined)?.trim();
export const CLIENT_SHARE_TOKEN: string =
  rawToken === "none" ? "" : rawToken || DEFAULT_CLIENT_SHARE_TOKEN;

/**
 * Sites whose share pages /client may show exactly as they are, inside the Client page.
 * Only these origins are ever embedded (never an arbitrary address from the URL).
 * Add more with VITE_EMBED_ORIGINS (comma-separated, no trailing slash).
 */
export const EMBED_ORIGINS: string[] = [
  "https://ikt-management-frontend.vercel.app",
  ...((import.meta.env.VITE_EMBED_ORIGINS as string | undefined) ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean),
];