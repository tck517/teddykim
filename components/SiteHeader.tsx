import Link from "next/link";

const NAV_LINKS = [
  { href: "/blog", label: "Blog" },
  { href: "/resources", label: "Resources" },
  { href: "/newsletter", label: "Newsletter" },
  { href: "/about", label: "About" },
] as const;

/**
 * SiteHeader — flat linear navigation bar matching docs/mockups/index.html.
 * Relative links only (no hardcoded application URLs).
 */
export function SiteHeader() {
  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-8">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-[var(--text)] no-underline"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius)] bg-[var(--primary)] text-xs font-semibold text-white"
          >
            TK
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            teddykim.com
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm sm:gap-x-8"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/#newsletter"
            className="rounded-[var(--radius)] bg-[var(--primary)] px-4 py-1.5 font-medium text-white transition-opacity hover:opacity-90"
          >
            Subscribe
          </Link>
        </nav>
      </div>
    </header>
  );
}
