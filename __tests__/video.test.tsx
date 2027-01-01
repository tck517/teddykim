import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Video, type VideoProvider } from "@/components/Video";

describe("<Video />", () => {
  it("renders a lazy responsive YouTube iframe with encoded id and descriptive title", () => {
    const { container } = render(
      <Video
        provider="youtube"
        id="abc123&autoplay=1"
        title="Companion walkthrough for @teddykim"
      />
    );

    const iframe = screen.getByTitle("Companion walkthrough for @teddykim");
    expect(iframe.tagName).toBe("IFRAME");
    expect(iframe.getAttribute("src")).toBe(
      "https://www.youtube.com/embed/abc123%26autoplay%3D1"
    );
    expect(iframe.getAttribute("loading")).toBe("lazy");
    expect(iframe.hasAttribute("allowfullscreen")).toBe(true);
    expect(container.querySelector(".aspect-video")).not.toBeNull();
  });

  it("renders a Vimeo iframe with optional encoded hash query parameter", () => {
    const { rerender } = render(
      <Video provider="vimeo" id="987654" title="Vimeo demo video" />
    );

    expect(screen.getByTitle("Vimeo demo video").getAttribute("src")).toBe(
      "https://player.vimeo.com/video/987654"
    );

    rerender(
      <Video
        provider="vimeo"
        id="987654"
        hash="deadbeef&x=1"
        title="Unlisted Vimeo demo"
      />
    );

    expect(screen.getByTitle("Unlisted Vimeo demo").getAttribute("src")).toBe(
      "https://player.vimeo.com/video/987654?h=deadbeef%26x%3D1"
    );
  });

  it("ignores hash parameter for YouTube embeds", () => {
    render(
      <Video
        provider="youtube"
        id="dQw4w9WgXcQ"
        hash="should-be-ignored"
        title="YouTube video without hash"
      />
    );

    expect(
      screen.getByTitle("YouTube video without hash").getAttribute("src")
    ).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
  });

  it("returns null without throwing on unknown provider or prototype keys", () => {
    const unknownProviders = ["dailymotion", "toString", "__proto__", ""];
    for (const provider of unknownProviders) {
      const { container } = render(
        <Video
          provider={provider as VideoProvider}
          id="dQw4w9WgXcQ"
          title="Descriptive title"
        />
      );
      expect(container.innerHTML, `provider="${provider}"`).toBe("");
    }
  });

  it("returns null when id or title is empty or whitespace (WCAG 4.1.2)", () => {
    const cases = [
      { id: "", title: "Valid title" },
      { id: "   ", title: "Valid title" },
      { id: "dQw4w9WgXcQ", title: "" },
      { id: "dQw4w9WgXcQ", title: "   " },
    ];

    for (const c of cases) {
      const { container } = render(
        <Video provider="youtube" id={c.id} title={c.title} />
      );
      expect(container.innerHTML).toBe("");
    }
  });
});
