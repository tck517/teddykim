import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("next/script", () => ({
  default: (props: {
    id?: string;
    src?: string;
    strategy?: string;
    children?: React.ReactNode;
  }) => (
    <div
      data-mock="next-script"
      data-testid={props.id ?? "plausible-script"}
      data-src={props.src}
      data-strategy={props.strategy}
    >
      {props.children}
    </div>
  ),
}));

import { PlausibleScript } from "@/components/PlausibleScript";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("PlausibleScript", () => {
  it("returns null when NEXT_PUBLIC_PLAUSIBLE_DOMAIN is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_DOMAIN", "");

    const { container } = render(<PlausibleScript />);
    expect(container.innerHTML).toBe("");
  });

  it("renders the pa-<id>.js bundle and init shim when set", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_DOMAIN", "abc123XYZ");

    const { container } = render(<PlausibleScript />);
    const scripts = container.querySelectorAll('[data-mock="next-script"]');

    expect(scripts).toHaveLength(2);
    expect(scripts[0]?.getAttribute("data-src")).toBe(
      "https://plausible.io/js/pa-abc123XYZ.js"
    );
    expect(scripts[0]?.getAttribute("data-strategy")).toBe("afterInteractive");

    expect(scripts[1]?.getAttribute("data-testid")).toBe("plausible-init");
    expect(scripts[1]?.getAttribute("data-strategy")).toBe("afterInteractive");
    expect(scripts[1]?.textContent).toContain("window.plausible=window.plausible");
    expect(scripts[1]?.textContent).toContain("plausible.init()");
  });
});
