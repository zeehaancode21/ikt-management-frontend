import { useEffect, useId } from "react";
import { setExplicitDirty } from "@/lib/unsavedChanges";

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