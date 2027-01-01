"use client";

import { usePathname } from "next/navigation";

/** Paths that render without site header or footer chrome. */
export const CHROME_FREE_PATHS = ["/start"] as const;

/**
 * ChromeGate — hides root-layout chrome (header/footer) on distraction-free
 * funnel pages such as `/start`. `usePathname` does not force dynamic
 * rendering, preserving static generation for public pages.
 */
export function ChromeGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (
    pathname !== null &&
    (CHROME_FREE_PATHS as readonly string[]).includes(pathname)
  ) {
    return null;
  }
  return <>{children}</>;
}
