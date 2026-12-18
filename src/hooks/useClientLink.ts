import { useSyncExternalStore } from "react";
import type { ShareKind } from "../api/share";

/**
 * The link the Client tab is showing. It is set when someone opens /client?link=..., or pastes
 * a link on Home, and is remembered in this browser so the Client tab keeps showing it.
 */
export interface ClientLink {
  kind: ShareKind;
  token: string;
  /** The full original link, when one was given (used to show the original page as it is). */
  url?: string;
}

const KEY = "ik-portal-client-link-v2"; // v2: drops any link remembered from before the built-in link was updated

function read(): ClientLink | null {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as ClientLink) : null;
    return v && v.token && (v.kind === "project" || v.kind === "rfi") ? v : null;
  } catch {
    return null;
  }
}

let cache: ClientLink | null = read();
const listeners = new Set<() => void>();

export function setClientLink(next: ClientLink | null) {
  if (cache?.kind === next?.kind && cache?.token === next?.token && cache?.url === next?.url) return;
  cache = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useClientLink(): ClientLink | null {
  return useSyncExternalStore(subscribe, () => cache, () => cache);
}