import { useEffect, useId } from "react";
import { setExplicitDirty, setDraftSaved } from "@/lib/unsavedChanges";

/**
 * Optional: tell the app that this screen currently holds unsaved data, for data
 * that is NOT in a plain input/textarea (custom dropdowns, rows in a table, ...).
 * Plain fields are already detected automatically.
 *
 *   useUnsavedChangesGuard(hasSomethingEntered && !saving);
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    setExplicitDirty(id, dirty);
    return () => setExplicitDirty(id, false);
  }, [id, dirty]);
}
/** Tell the popup that what was typed here is kept as a draft, so leaving loses nothing. */
export function useDraftSaved(saved: boolean) {
  const id = useId();
  useEffect(() => {
    setDraftSaved(id, saved);
    return () => setDraftSaved(id, false);
  }, [id, saved]);
}