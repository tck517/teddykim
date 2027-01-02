import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import MarketingLayout, {
  dynamic as layoutDynamic,
} from "@/app/(marketing)/layout";
import HomePage, { dynamic as homeDynamic } from "@/app/(marketing)/page";
import AboutPage, { dynamic as aboutDynamic } from "@/app/(marketing)/about/page";
import PrivacyPage, {
  dynamic as privacyDynamic,
} from "@/app/(marketing)/privacy/page";

const FORBIDDEN_COPY = [/\$/, /\bstripe\b/i, /\bpricing\b/i, /not-an-email/i];
const ALLOWED_EXTERNAL_HOSTS = new Set(["www.youtube.com"]);

function assertNoNestedMain(container: HTMLElement) {
  expect(container.querySelectorAll("main")).toHaveLength(0);
}

function assertLinksSafe(container: HTMLElement) {
  const anchors = Array.from(container.querySelectorAll("a"));
  expect(anchors.length).toBeGreaterThan(0);

  for (const anchor of anchors) {
    const href = anchor.getAttribute("href");
    expect(href, `anchor "${anchor.textContent}" missing href`).toBeTruthy();
    if (!href) continue;

    if (href.startsWith("/") || href.startsWith("#")) {
      continue;
    }

    const parsed = new URL(href);
    expect(
      ALLOWED_EXTERNAL_HOSTS.has(parsed.host),
      `unexpected external host in href="${href}"`
    ).toBe(true);

    const rel = anchor.getAttribute("rel") ?? "";
    expect(rel).toContain("noopener");
    expect(rel).toContain("noreferrer");
  }
}

function assertNoForbiddenCopy(container: HTMLElement) {
  const text = container.textContent ?? "";
  for (const pattern of FORBIDDEN_COPY) {
    expect(text).not.toMatch(pattern);
  }
}

describe("marketing layout", () => {
  it("forces static rendering and passes children through without <main>", () => {
    expect(layoutDynamic).toBe("force-static");

    const { container } = render(
      <MarketingLayout>
        <section aria-label="Sample">Hello</section>
      </MarketingLayout>
    );

    assertNoNestedMain(container);
    expect(container.querySelector("header")).toBeNull();
    expect(container.querySelector("footer")).toBeNull();
    expect(screen.getByText("Hello")).toBeDefined();
  });
});

describe("home page (/)", () => {
  it("forces static rendering and renders semantic sections with expected h1", () => {
    expect(homeDynamic).toBe("force-static");

    const { container } = render(<HomePage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /deep-dive notes & checklists from the @teddykim channel/i,
      })
    ).toBeDefined();

    assertNoNestedMain(container);
    expect(container.querySelectorAll("section").length).toBeGreaterThanOrEqual(
      4
    );
    expect(container.querySelectorAll("article").length).toBeGreaterThanOrEqual(
      4
    );
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(container.querySelector("form")).not.toBeNull();
    expect(screen.getByLabelText(/email address/i)).toBeDefined();

    assertLinksSafe(container);
    assertNoForbiddenCopy(container);
  });

  it("exposes in-page anchors and links to /blog, /newsletter, and /privacy", () => {
    const { container } = render(<HomePage />);

    expect(container.querySelector("#posts")).not.toBeNull();
    expect(container.querySelector("#resources")).not.toBeNull();
    expect(container.querySelector("#newsletter")).not.toBeNull();

    const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href")
    );
    expect(hrefs).toContain("#newsletter");
    expect(hrefs).toContain("#resources");
    expect(hrefs).toContain("/blog");
    expect(hrefs).toContain("/newsletter");
    expect(hrefs).toContain("/privacy");
    expect(hrefs).toContain("https://www.youtube.com/@teddykim");

    // Resource card titles (not category eyebrows) are exposed as h3 headings.
    expect(
      screen.getByRole("heading", { level: 3, name: "Production Launch Checklist" })
    ).toBeDefined();
    expect(
      screen.getByRole("heading", { level: 3, name: "Video Companion Starter Kit" })
    ).toBeDefined();
    expect(
      screen.getByRole("heading", { level: 3, name: "Past Newsletter Issues" })
    ).toBeDefined();
  });
});

describe("about page (/about)", () => {
  it("forces static rendering and describes @teddykim and video-studio", () => {
    expect(aboutDynamic).toBe("force-static");

    const { container } = render(<AboutPage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /about teddy kim & teddykim\.com/i,
      })
    ).toBeDefined();

    assertNoNestedMain(container);
    expect(container.querySelectorAll("article")).toHaveLength(1);
    expect(container.querySelectorAll("section").length).toBeGreaterThanOrEqual(
      3
    );
    expect(container.textContent).toContain("feature-x/video-studio");
    expect(container.textContent).toContain("@teddykim");

    assertLinksSafe(container);
    assertNoForbiddenCopy(container);
  });
});

describe("privacy page (/privacy)", () => {
  it("forces static rendering and covers Plausible, double opt-in, hashing, and unsubscribe", () => {
    expect(privacyDynamic).toBe("force-static");

    const { container } = render(<PrivacyPage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /privacy policy/i,
      })
    ).toBeDefined();

    assertNoNestedMain(container);
    expect(container.querySelectorAll("article")).toHaveLength(1);
    expect(container.querySelectorAll("section").length).toBeGreaterThanOrEqual(
      4
    );

    const text = container.textContent ?? "";
    expect(text).toMatch(/plausible/i);
    expect(text).toMatch(/cookie-free|without cookies/i);
    expect(text).toMatch(/double opt-in/i);
    expect(text).toMatch(/sha-256/i);
    expect(text).toMatch(/one-click unsubscribe/i);
    expect(text).toMatch(/list-unsubscribe/i);
    expect(text).toMatch(/sendDefaultPii:\s*false/);

    assertLinksSafe(container);
    assertNoForbiddenCopy(container);
  });
});
