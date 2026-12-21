// Keeps unsent form input on this device, so a refresh or expired login doesn't lose it.
const PREFIX = "form-draft:";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function readDraft<T>(key: string): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + key) || "null");
    if (!saved || Date.now() - saved.at > MAX_AGE_MS) return null;
    return saved.data as T;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, data: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* storage full or blocked: drafts are optional */
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}