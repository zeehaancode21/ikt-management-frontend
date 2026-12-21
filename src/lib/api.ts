import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "@/lib/config";
import { markSaved } from "@/lib/unsavedChanges";

// Single source of truth lives in AuthContext (includes "LEAD").
export type { Role } from "@/context/AuthContext";

// Render free-tier cold starts can take 30-60s, so the timeout needs enough
// room for that on top of normal request time.
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 70000,
  headers: {
    "Content-Type": "application/json",
  },
});

// ─── Coalesce identical concurrent GETs ─────────────────────────────────────
// If two components ask for the SAME url + params at the same moment (e.g. the RFI page and the
// Projects section both reading /project-status/records), only ONE network request is made and
// both get the answer. Nothing is stored afterwards (no memory growth): the entry is removed the
// moment the request settles. Requests with an AbortSignal are never shared.
const inflightGets = new Map<string, Promise<unknown>>();
const rawGet = api.get.bind(api) as typeof api.get;
api.get = ((url: string, config?: Record<string, unknown>) => {
  if (config?.signal) return rawGet(url, config as never);
  let key: string;
  try {
    key = `${localStorage.getItem("token") ?? ""}|${url}|${JSON.stringify(config?.params ?? {})}`;
  } catch {
    return rawGet(url, config as never);
  }
  const existing = inflightGets.get(key);
  if (existing) return existing as ReturnType<typeof rawGet>;
  const p = rawGet(url, config as never).finally(() => {
    inflightGets.delete(key);
  });
  inflightGets.set(key, p);
  return p;
}) as typeof api.get;

// ─── Request interceptor ────────────────────────────────────────────────────
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Cold-start retry config ────────────────────────────────────────────────
// Extends the request config so TypeScript knows about our custom flag.
type RetryableConfig = InternalAxiosRequestConfig & { _retriedForColdStart?: boolean };

const isLikelyColdStart = (error: AxiosError): boolean => {
  // No response at all (timeout or connection refused/reset) is the
  // signature of hitting a sleeping Render free-tier service.
  return !error.response;
};

// ─── Response interceptor ───────────────────────────────────────────────────
api.interceptors.response.use(
  (response) => {
    // A successful save (anything that isn't a plain read) means whatever is on
    // screen is no longer "unsaved" — see lib/unsavedChanges.ts.
    const m = (response.config?.method ?? "get").toLowerCase();
    if (m !== "get" && m !== "head" && m !== "options") markSaved();
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config as RetryableConfig | undefined;

    // Retry once if this looks like a cold start and we haven't retried yet.
    // Only idempotent methods are retried: re-sending a POST/PUT/PATCH/DELETE
    // after a timeout could create or apply the change twice. Cancelled
    // (aborted) requests are never retried.
    const method = (config?.method ?? "get").toLowerCase();
    const isIdempotent = method === "get" || method === "head" || method === "options";

    if (
      config &&
      isIdempotent &&
      !axios.isCancel(error) &&
      isLikelyColdStart(error) &&
      !config._retriedForColdStart
    ) {
      config._retriedForColdStart = true;
      // UX only: tell the person why things are slow instead of looking frozen.
      try {
        window.dispatchEvent(new Event("app:server-waking"));
      } catch {
        /* ignore */
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return api(config);
    }

    // Handle 401 Unauthorized — clear session and redirect to login
    if (error.response?.status === 401) {
      // UX only: remember that this was an expired session (not a wrong password)
      // and which page they were on, so Login can explain it and bring them back.
      try {
        if (
          localStorage.getItem("token") &&
          !window.location.pathname.includes("/login") &&
          !window.location.pathname.startsWith("/share")
        ) {
          sessionStorage.setItem("session-expired", "1");
          sessionStorage.setItem("return-to", window.location.pathname + window.location.search);
        }
      } catch {
        /* storage blocked - skip the friendly notice */
      }
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("name");
      localStorage.removeItem("roleName");

      // Send the person to Login (it explains the expired session and brings them back).
      // Public client pages (/share, /client) are never redirected.
      const path = window.location.pathname;
      if (
        !path.includes("/login") &&
        !path.startsWith("/share") &&
        !path.startsWith("/client")
      ) {
        window.location.replace("/login");
      }
    }

    return Promise.reject(error);
  }
);

// Robustly extracts a human-readable message from an Axios error.
// The backend is inconsistent about error shape across controllers:
//   • Most LeaveController (and similar) validation failures respond with
//     a PLAIN STRING body, e.g. res.status(400).body("Only an approved
//     leave can have a change requested.") → error.response.data is just
//     that string.
//   • GlobalExceptionHandler wraps uncaught exceptions as
//     { success: false, error: "..." } (note: "error", not "message").
//   • Some other endpoints may still use { message: "..." }.
// This checks all of those, in order, before falling back to Axios's own
// generic message.
export const getErrorMessage = (error: unknown): string => {
  if (error && typeof error === "object" && "response" in error) {
    const response = (error as { response?: { data?: unknown } }).response;
    const data = response?.data;

    // 1. Plain string body — the most common case in this codebase.
    if (typeof data === "string" && data.trim().length > 0) {
      return data;
    }

    // 2. JSON body with a `message` field.
    if (data && typeof data === "object") {
      const obj = data as { message?: string; error?: string };
      if (obj.message) return obj.message;
      // 3. JSON body with an `error` field (GlobalExceptionHandler's ApiResponse.error()).
      if (obj.error) return obj.error;
    }
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong";
};

export default api;