export const dynamic = "force-static";

/**
 * Static-only layout for `/blog` and `/blog/[slug]`.
 * Root chrome (`SiteHeader`, `<main id="main-content">`, and `SiteFooter`) is
 * owned by `app/layout.tsx` via `ChromeGate`, so this layout renders no `<main>`.
 */
export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
