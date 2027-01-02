import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const NOT_FOUND_ERROR = "NEXT_NOT_FOUND";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND_ERROR);
  },
}));

import BlogLayout, { dynamic as blogLayoutDynamic } from "@/app/blog/layout";
import BlogIndexPage, { dynamic as blogIndexDynamic } from "@/app/blog/page";
import BlogPostPage, {
  dynamicParams,
  generateMetadata,
  generateStaticParams,
} from "@/app/blog/[slug]/page";
import sitemap, { dynamic as sitemapDynamic } from "@/app/sitemap";
import * as contentModule from "@/lib/content";

const FORBIDDEN_COPY = [/\$/, /\bstripe\b/i, /\bpricing\b/i];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("blog layout", () => {
  it("forces static rendering and renders no nested <main>", () => {
    expect(blogLayoutDynamic).toBe("force-static");

    const { container } = render(
      <BlogLayout>
        <section>Post body</section>
      </BlogLayout>
    );

    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(screen.getByText("Post body")).toBeDefined();
  });
});

describe("/blog index page", () => {
  it("forces static rendering and displays published companion posts", () => {
    expect(blogIndexDynamic).toBe("force-static");

    const { container } = render(<BlogIndexPage />);

    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /technical notes from @teddykim/i,
      })
    ).toBeDefined();
    expect(
      screen.getByRole("link", {
        name: /welcome to teddykim\.com/i,
      })
    ).toBeDefined();

    const text = container.textContent ?? "";
    for (const pattern of FORBIDDEN_COPY) {
      expect(text).not.toMatch(pattern);
    }

    const ctaLinks = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href")
    );
    expect(ctaLinks).toContain("/blog/welcome-to-teddykim");
    expect(ctaLinks).toContain("/newsletter");
    expect(container.querySelector("form")).not.toBeNull();
    expect(screen.getByLabelText(/email address/i)).toBeDefined();
  });
});

describe("/blog/[slug] post page", () => {
  it("generates static params for published posts and disables dynamicParams", async () => {
    expect(dynamicParams).toBe(false);
    const params = await generateStaticParams();
    expect(params).toContainEqual({ slug: "welcome-to-teddykim" });
  });

  it("compiles MDX with YouTube iframe, back link, tags, and newsletter CTA without nested <main>", async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: "welcome-to-teddykim" }),
    });
    expect(metadata.title).toContain("Welcome to teddykim.com");
    expect(metadata.openGraph).toMatchObject({
      type: "article",
      title: metadata.title,
    });

    const element = await BlogPostPage({
      params: Promise.resolve({ slug: "welcome-to-teddykim" }),
    });
    const { container } = render(element);

    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /welcome to teddykim\.com/i,
      })
    ).toBeDefined();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /how videos and notes fit together/i,
      })
    ).toBeDefined();

    const iframe = screen.getByTitle(
      "@teddykim YouTube channel companion walkthrough"
    );
    expect(iframe.tagName).toBe("IFRAME");
    expect(iframe.getAttribute("src")).toBe(
      "https://www.youtube.com/embed/dQw4w9WgXcQ"
    );

    const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href")
    );
    expect(hrefs).toContain("/blog");
    expect(hrefs).toContain("/newsletter");
    expect(container.querySelector("form")).not.toBeNull();
    expect(screen.getByLabelText(/email address/i)).toBeDefined();

    const text = container.textContent ?? "";
    for (const pattern of FORBIDDEN_COPY) {
      expect(text).not.toMatch(pattern);
    }
  });

  it("calls notFound() and returns empty metadata on unknown slug", async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: "missing-post" }),
    });
    expect(metadata).toEqual({});

    await expect(
      BlogPostPage({
        params: Promise.resolve({ slug: "missing-post" }),
      })
    ).rejects.toThrow(NOT_FOUND_ERROR);
  });

  it("calls notFound() and returns empty metadata when loading a draft post in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://teddykim.onrender.com");

    vi.spyOn(contentModule, "loadContent").mockImplementation(() => {
      throw new Error('Content not found: collection="blog" slug="prod-draft"');
    });

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: "prod-draft" }),
    });
    expect(metadata).toEqual({});

    await expect(
      BlogPostPage({
        params: Promise.resolve({ slug: "prod-draft" }),
      })
    ).rejects.toThrow(NOT_FOUND_ERROR);
  });
});

describe("app/sitemap.ts", () => {
  it("forces dynamic rendering so runtime origin and draft visibility are never stale", () => {
    expect(sitemapDynamic).toBe("force-dynamic");
  });
  it("derives origin from SITE_URL over RENDER_EXTERNAL_URL with no hardcoded domain", async () => {
    vi.stubEnv("SITE_URL", "https://custom-preview.example.test/");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://ignored.onrender.com");

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain("https://custom-preview.example.test/");
    expect(urls).toContain("https://custom-preview.example.test/about");
    expect(urls).toContain("https://custom-preview.example.test/privacy");
    expect(urls).toContain("https://custom-preview.example.test/blog");
    expect(urls).toContain("https://custom-preview.example.test/newsletter");
    expect(urls).toContain(
      "https://custom-preview.example.test/blog/welcome-to-teddykim"
    );
  });

  it("falls back to RENDER_EXTERNAL_URL when SITE_URL is unset and excludes production drafts", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://app-prod.onrender.com");

    vi.spyOn(contentModule, "listContent").mockImplementation(() => [
      {
        slug: "published-only",
        frontmatter: {
          title: "Published Only",
          date: "2027-01-01",
          description: "Visible",
          draft: false,
        },
      },
    ]);

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain("https://app-prod.onrender.com/blog/published-only");
    expect(urls.every((u) => u.startsWith("https://app-prod.onrender.com/"))).toBe(
      true
    );
    expect(contentModule.listContent).toHaveBeenCalledWith("blog");
  });
});
