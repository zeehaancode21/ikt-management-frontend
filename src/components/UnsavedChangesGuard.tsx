import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import { UNSAFE_NavigationContext, useLocation } from "react-router-dom";
import { confirmAsync } from "@/lib/confirm";
import {
  hasUnsavedChanges,
  installUnsavedTracking,
  isDraftSaved,
  resetUnsavedTracking,
} from "@/lib/unsavedChanges";

const ask = () =>
  confirmAsync(isDraftSaved() ? {
    title: "Leave this page?",
    description: "What you've entered is saved as a draft on this device. You can finish it later.",
    confirmLabel: "Save draft & leave",
    cancelLabel: "Stay on this page",
  } : {
    title: "You have unsaved data",
    description:
      "You have added data on this screen that hasn't been saved.\nIf you leave now it will be lost. Do you want to discard it?",
    confirmLabel: "Discard & leave",
    cancelLabel: "Stay on this page",
    destructive: true,
  });

const pathOf = (to: unknown, current: string): string => {
  try {
    if (typeof to === "string") return new URL(to, window.location.origin).pathname;
    const p = (to as { pathname?: string })?.pathname;
    return p ? new URL(p, window.location.origin).pathname : current;
  } catch {
    return current;
  }
};

/**
 * Mount once INSIDE <BrowserRouter>. Before the person switches to another page
 * (sidebar, tabs, links, buttons that navigate, browser Back/Forward, closing or
 * refreshing the tab) it asks whether to discard the data they have added.
 */
export function UnsavedChangesGuard() {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const location = useLocation();

  const currentPath = useRef(location.pathname);
  const lastIdx = useRef<number | null>(
    (window.history.state as { idx?: number } | null)?.idx ?? null
  );

  useEffect(() => installUnsavedTracking(), []);

  // Moving to a new page: whatever was typed is either saved or discarded.
  useEffect(() => {
    currentPath.current = location.pathname;
    lastIdx.current = (window.history.state as { idx?: number } | null)?.idx ?? lastIdx.current;
    resetUnsavedTracking();
  }, [location.pathname]);

  // Links, tabs, sidebar and navigate("/x") calls.
  useEffect(() => {
    const nav = navigator as unknown as {
      push: (to: unknown, state?: unknown, opts?: unknown) => void;
    };
    const originalPush = nav.push;

    nav.push = (to, state, opts) => {
      const samePage = pathOf(to, currentPath.current) === currentPath.current;
      if (samePage || !hasUnsavedChanges()) {
        originalPush.call(nav, to, state, opts);
        return;
      }
      ask().then((discard) => {
        if (discard) {
          resetUnsavedTracking();
          originalPush.call(nav, to, state, opts);
        }
      });
    };

    return () => {
      nav.push = originalPush;
    };
  }, [navigator]);

  // Browser Back / Forward. Registered in a layout effect + capture phase so it runs
  // before the router's own popstate listener.
  useLayoutEffect(() => {
    let swallowNext = false;
    let allowNext = false;

    const onPopState = (e: PopStateEvent) => {
      if (swallowNext) {
        swallowNext = false;
        e.stopImmediatePropagation();
        return;
      }
      if (allowNext) {
        allowNext = false;
        return;
      }

      const newIdx = (window.history.state as { idx?: number } | null)?.idx;
      const samePage = window.location.pathname === currentPath.current;
      if (samePage || !hasUnsavedChanges()) {
        lastIdx.current = newIdx ?? lastIdx.current;
        return;
      }

      const delta = lastIdx.current != null && newIdx != null ? lastIdx.current - newIdx : 0;
      if (!delta) return; // can't undo it safely; don't trap the person

      // Hold the router back, put the URL where it was, then ask.
      e.stopImmediatePropagation();
      swallowNext = true;
      window.history.go(delta);

      ask().then((discard) => {
        if (discard) {
          resetUnsavedTracking();
          allowNext = true;
          window.history.go(-delta);
        }
      });
    };

    window.addEventListener("popstate", onPopState, true);
    return () => window.removeEventListener("popstate", onPopState, true);
  }, []);

  // Closing / refreshing the tab.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      // A saved draft comes back after a refresh, so no browser warning is needed.
      if (!hasUnsavedChanges() || isDraftSaved()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return null;
}