import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const mockUsePathname = vi.fn<() => string | null>();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

import { CHROME_FREE_PATHS, ChromeGate } from "@/components/ChromeGate";

beforeEach(() => {
  mockUsePathname.mockReset();
});

describe("ChromeGate", () => {
  it("exports /start as a chrome-free path", () => {
    expect(CHROME_FREE_PATHS).toContain("/start");
  });

  it("hides children on /start", () => {
    mockUsePathname.mockReturnValue("/start");

    render(
      <ChromeGate>
        <div data-testid="chrome">Header</div>
      </ChromeGate>
    );

    expect(screen.queryByTestId("chrome")).toBeNull();
  });

  it("renders children on / and /blog", () => {
    mockUsePathname.mockReturnValue("/");
    const { rerender } = render(
      <ChromeGate>
        <div data-testid="chrome">Header</div>
      </ChromeGate>
    );
    expect(screen.getByTestId("chrome")).toBeDefined();

    mockUsePathname.mockReturnValue("/blog");
    rerender(
      <ChromeGate>
        <div data-testid="chrome">Header</div>
      </ChromeGate>
    );
    expect(screen.getByTestId("chrome")).toBeDefined();
  });

  it("renders children when pathname is null", () => {
    mockUsePathname.mockReturnValue(null);

    render(
      <ChromeGate>
        <div data-testid="chrome">Header</div>
      </ChromeGate>
    );

    expect(screen.getByTestId("chrome")).toBeDefined();
  });
});
