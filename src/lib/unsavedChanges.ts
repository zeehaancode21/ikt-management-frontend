// src/lib/unsavedChanges.ts
//
// Tracks whether the person has typed/entered data on the current screen that has
// not been saved yet, so <UnsavedChangesGuard /> can ask "discard it?" before they
// switch to another page.
//
// Two sources are combined:
//   1. Automatic  – every text-like field (input / textarea / select) the person edits
//      is watched. A field counts as "unsaved" while its value differs from the value
//      it had when they first focused it. Fields that are removed from the page, or
//      put back to their original value, stop counting. Search / filter boxes, the
//      sidebar and the login page are ignored.
//   2. Explicit   – a screen can call useUnsavedChangesGuard(dirty) for data that is
//      not held in a plain field (custom dropdowns, rows in a table, ...).
//
// A successful save (any non-GET API call that succeeds) clears the automatic state,
// see lib/api.ts. Nothing is stored or sent anywhere.

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const baseline = new WeakMap<Field, string>();
const edited = new Set<Field>();
const explicit = new Map<string, boolean>();

const IGNORED_INPUT_TYPES = new Set([
  "checkbox", "radio", "file", "range", "color",
  "button", "submit", "reset", "hidden", "image", "search",
]);

// Pages where typed values are never "work in progress".
const IGNORED_PATHS = ["/login", "/share", "/client"];

const isField = (t: EventTarget | null): t is Field =>
  t instanceof HTMLInputElement ||
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement;

function isTrackable(el: Field): boolean {
  if (el instanceof HTMLInputElement && IGNORED_INPUT_TYPES.has(el.type)) return false;
  if (el.disabled || (el as HTMLInputElement).readOnly) return false;
  if (IGNORED_PATHS.some((p) => window.location.pathname.startsWith(p))) return false;

  // Sidebar / navigation, search widgets, and anything opted out with data-unsaved-ignore.
  if (el.closest('[data-unsaved-ignore], nav, aside, [role="search"], [cmdk-root]')) return false;

  // Search and filter boxes are not "data added".
  const hint = [
    el.getAttribute("placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("name"),
    el.id,
  ].filter(Boolean).join(" ");
  if (/search|filter/i.test(hint)) return false;

  return true;
}

function onFocusIn(e: Event) {
  const el = e.target;
  if (!isField(el) || !isTrackable(el)) return;
  if (!baseline.has(el)) baseline.set(el, el.value);
}

function onEdit(e: Event) {
  const el = e.target;
  if (!isField(el) || !isTrackable(el)) return;
  if (!baseline.has(el)) baseline.set(el, "");
  edited.add(el);
}

let installed = false;
export function installUnsavedTracking() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("input", onEdit, true);
  document.addEventListener("change", onEdit, true);
}

/** True while there is data on screen that has not been saved. */
export function hasUnsavedChanges(): boolean {
  for (const v of explicit.values()) if (v) return true;

  let dirty = false;
  for (const el of [...edited]) {
    if (!el.isConnected || el.value === (baseline.get(el) ?? "")) {
      edited.delete(el);
    } else if (el.value.trim() !== "" || (baseline.get(el) ?? "") !== "") {
      dirty = true;
    }
  }
  return dirty;
}

// Screens whose input is currently auto-saved as a draft on this device.
const drafts = new Set<string>();

export function setDraftSaved(id: string, saved: boolean) {
  if (saved) drafts.add(id);
  else drafts.delete(id);
}

export const isDraftSaved = () => drafts.size > 0;

/** Called after a successful save: what is on screen now is the new "clean" state. */
export function markSaved() {
  edited.forEach((el) => baseline.set(el, el.value));
  edited.clear();
}

/** Called when the person leaves the page (discarded or saved). */
export function resetUnsavedTracking() {
  edited.clear();
  explicit.clear();
}

export function setExplicitDirty(id: string, dirty: boolean) {
  if (dirty) explicit.set(id, true);
  else explicit.delete(id);
}