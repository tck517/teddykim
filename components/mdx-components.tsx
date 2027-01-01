/**
 * MDX component map for teddykim.com blog posts.
 *
 * Wires `<Video />` and linear-styled link/element defaults into the
 * @mdx-js/mdx evaluate pipeline. Internal links stay relative via Next.js Link.
 */

import Link from "next/link";
import type { AnchorHTMLAttributes, ComponentPropsWithoutRef } from "react";
import type { MDXComponents } from "mdx/types";
import { Video } from "@/components/Video";

function MdxLink({
  href,
  children,
  className = "",
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const linkClass =
    `font-medium text-[var(--primary)] underline decoration-[var(--primary)]/40 underline-offset-4 transition-colors hover:decoration-[var(--primary)] ${className}`.trim();

  const trimmed = typeof href === "string" ? href.trim() : "";
  if (!trimmed) {
    return <span>{children}</span>;
  }

  // Single-slash relative paths (never protocol-relative "//" or "/\") and fragments.
  if (
    (trimmed.startsWith("/") &&
      !trimmed.startsWith("//") &&
      !trimmed.startsWith("/\\")) ||
    trimmed.startsWith("#")
  ) {
    return (
      <Link {...rest} href={trimmed} className={linkClass}>
        {children}
      </Link>
    );
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return (
      <a
        {...rest}
        href={trimmed}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        {children}
        <span className="sr-only"> (opens in new tab)</span>
      </a>
    );
  }

  if (/^mailto:/i.test(trimmed)) {
    return (
      <a {...rest} href={trimmed} className={linkClass}>
        {children}
      </a>
    );
  }

  // Reject protocol-relative URLs, dangerous schemes (javascript/data/vbscript), and bare strings.
  return <span>{children}</span>;
}

function MdxPre({
  className = "",
  ...props
}: ComponentPropsWithoutRef<"pre">) {
  return (
    <pre
      className={`overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[#1A1B25] p-4 text-sm leading-relaxed text-[#F5F6FA] ${className}`.trim()}
      {...props}
    />
  );
}

function MdxBlockquote({
  className = "",
  ...props
}: ComponentPropsWithoutRef<"blockquote">) {
  return (
    <blockquote
      className={`border-l-2 border-[var(--primary)] bg-[var(--surface)] px-4 py-2 text-[var(--text-muted)] ${className}`.trim()}
      {...props}
    />
  );
}

export const mdxComponents: MDXComponents = {
  Video,
  a: MdxLink,
  pre: MdxPre,
  blockquote: MdxBlockquote,
};

export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    ...mdxComponents,
    ...components,
  };
}
