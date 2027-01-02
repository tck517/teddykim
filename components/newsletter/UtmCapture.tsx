"use client";

import { useEffect } from "react";
import { captureUtmsFromSearch } from "@/lib/newsletter/attribution-client";

/**
 * Captures UTM query parameters from window.location.search into the `tk_utm`
 * cookie on mount. Intentionally avoids `useSearchParams()` so static routes
 * build cleanly without Suspense boundaries.
 */
export function UtmCapture() {
  useEffect(() => {
    captureUtmsFromSearch(window.location.search);
  }, []);

  return null;
}
