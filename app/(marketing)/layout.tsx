export const dynamic = "force-static";

/**
 * Static-only route group layout for public marketing pages (`/`, `/about`,
 * `/privacy`). Root chrome (`SiteHeader`, `<main id="main-content">`, and
 * `SiteFooter`) is owned by `app/layout.tsx` via `ChromeGate`.
 */
export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
