import Link from "next/link";

const FOOTER_LINKS = [
  { href: "/blog", label: "Blog" },
  { href: "/resources", label: "Resources" },
  { href: "/newsletter", label: "Newsletter" },
] as const;

/**
 * SiteFooter — flat linear footer matching docs/mockups/index.html.
 * Uses relative internal links and the external @teddykim YouTube channel URL.
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-10 text-sm text-[var(--text-muted)] sm:flex-row sm:px-8">
        <p>&copy; 2027 teddykim.com</p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center justify-center gap-6">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="transition-colors hover:text-[var(--text)]"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <a
                href="https://www.youtube.com/@teddykim"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[var(--text)]"
              >
                YouTube (@teddykim)
              </a>
            </li>
            <li>
              <Link
                href="/privacy"
                className="transition-colors hover:text-[var(--text)]"
              >
                Privacy
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
