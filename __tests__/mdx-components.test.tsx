import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes, ComponentType } from "react";

import { mdxComponents } from "@/components/mdx-components";

const MdxLink = mdxComponents.a as ComponentType<
  AnchorHTMLAttributes<HTMLAnchorElement>
>;

describe("mdxComponents.a (MdxLink)", () => {
  it("renders relative paths and fragments as links without target=_blank", () => {
    render(
      <>
        <MdxLink href="/blog">Internal</MdxLink>
        <MdxLink href="#section">Anchor</MdxLink>
        <MdxLink href="  /about  ">Trimmed</MdxLink>
      </>
    );

    const internal = screen.getByRole("link", { name: "Internal" });
    expect(internal.getAttribute("href")).toBe("/blog");
    expect(internal.getAttribute("target")).toBeNull();

    const anchor = screen.getByRole("link", { name: "Anchor" });
    expect(anchor.getAttribute("href")).toBe("#section");
    expect(anchor.getAttribute("target")).toBeNull();

    const trimmed = screen.getByRole("link", { name: "Trimmed" });
    expect(trimmed.getAttribute("href")).toBe("/about");
  });

  it("renders http/https URLs (case-insensitive) safely with locked target and rel", () => {
    render(
      <>
        <MdxLink href="http://example.com">HTTP</MdxLink>
        <MdxLink href="https://example.com/path">HTTPS</MdxLink>
        <MdxLink
          href="HTTPS://EXAMPLE.COM/UPPER"
          target="_self"
          rel="opener"
        >
          Upper
        </MdxLink>
      </>
    );

    const httpLink = screen.getByRole("link", {
      name: /HTTP \(opens in new tab\)/i,
    });
    expect(httpLink.getAttribute("href")).toBe("http://example.com");
    expect(httpLink.getAttribute("target")).toBe("_blank");
    expect(httpLink.getAttribute("rel")).toBe("noopener noreferrer");

    const httpsLink = screen.getByRole("link", {
      name: /HTTPS \(opens in new tab\)/i,
    });
    expect(httpsLink.getAttribute("href")).toBe("https://example.com/path");
    expect(httpsLink.getAttribute("target")).toBe("_blank");
    expect(httpsLink.getAttribute("rel")).toBe("noopener noreferrer");

    const upperLink = screen.getByRole("link", {
      name: /Upper \(opens in new tab\)/i,
    });
    expect(upperLink.getAttribute("href")).toBe("HTTPS://EXAMPLE.COM/UPPER");
    expect(upperLink.getAttribute("target")).toBe("_blank");
    expect(upperLink.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("renders mailto links (case-insensitive) without target=_blank", () => {
    render(
      <>
        <MdxLink href="mailto:hello@example.com">Email</MdxLink>
        <MdxLink href="MAILTO:hello@example.com">Upper Email</MdxLink>
      </>
    );

    const mail = screen.getByRole("link", { name: "Email" });
    expect(mail.getAttribute("href")).toBe("mailto:hello@example.com");
    expect(mail.getAttribute("target")).toBeNull();

    const upperMail = screen.getByRole("link", { name: "Upper Email" });
    expect(upperMail.getAttribute("href")).toBe("MAILTO:hello@example.com");
  });

  it("rejects protocol-relative URLs, dangerous schemes, bare strings, and empty/missing href", () => {
    const cases = [
      { label: "ProtocolRelative", href: "//evil.example/phish" },
      { label: "BackslashProtocolRelative", href: "/\\evil.example/phish" },
      { label: "Javascript", href: "javascript:alert(1)" },
      { label: "JavascriptUpper", href: "JaVaScRiPt:alert(1)" },
      { label: "Data", href: "data:text/html,<script>alert(1)</script>" },
      { label: "Vbscript", href: "vbscript:msgbox(1)" },
      { label: "Bare", href: "example.com" },
      { label: "Empty", href: "" },
      { label: "Whitespace", href: "   " },
      { label: "Missing", href: undefined },
    ];

    const { container } = render(
      <>
        {cases.map((item) => (
          <MdxLink key={item.label} href={item.href}>
            {item.label}
          </MdxLink>
        ))}
      </>
    );

    expect(container.querySelectorAll("a")).toHaveLength(0);
    for (const item of cases) {
      const el = screen.getByText(item.label);
      expect(el.tagName).toBe("SPAN");
      expect(el.getAttribute("href")).toBeNull();
    }
  });
});
