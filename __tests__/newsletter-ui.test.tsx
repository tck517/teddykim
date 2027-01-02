import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscribeForm } from "@/components/newsletter/SubscribeForm";
import { UtmCapture } from "@/components/newsletter/UtmCapture";
import NewsletterConfirmedPage, {
  dynamic as confirmedDynamic,
  metadata as confirmedMetadata,
} from "@/app/(marketing)/newsletter/confirmed/page";
import NewsletterUnsubscribedPage, {
  dynamic as unsubDynamic,
  metadata as unsubMetadata,
} from "@/app/(marketing)/newsletter/unsubscribed/page";
import NewsletterLinkExpiredPage, {
  dynamic as expiredDynamic,
  metadata as expiredMetadata,
} from "@/app/(marketing)/newsletter/link-expired/page";
import NewsletterInvalidLinkPage, {
  dynamic as invalidDynamic,
  metadata as invalidMetadata,
} from "@/app/(marketing)/newsletter/invalid-link/page";

describe("UtmCapture", () => {
  beforeEach(() => {
    document.cookie = "tk_utm=; Path=/; Max-Age=0";
  });

  it("captures UTM params from window.location.search on mount", () => {
    window.history.replaceState(
      {},
      "",
      "/?utm_source=youtube&utm_medium=desc&utm_campaign=v1"
    );
    const { container } = render(<UtmCapture />);
    expect(container.innerHTML).toBe("");
    expect(document.cookie).toContain("tk_utm=");
    expect(decodeURIComponent(document.cookie)).toContain("youtube");
  });
});

describe("SubscribeForm", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = "tk_utm=; Path=/; Max-Age=0";
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders WCAG-accessible email input, explicit label, aria-describedby, and hidden honeypot", () => {
    const { container } = render(
      <SubscribeForm source="homepage" sourceDetail="home-footer" />
    );
    const input = screen.getByLabelText(/email address/i);
    expect(input.getAttribute("type")).toBe("email");
    expect(input.getAttribute("aria-invalid")).toBe("false");
    expect(input.getAttribute("aria-describedby")).toBeTruthy();

    const honeypot = container.querySelector('input[name="website"]');
    expect(honeypot).not.toBeNull();
    expect(honeypot?.getAttribute("tabindex")).toBe("-1");
    expect(honeypot?.getAttribute("aria-hidden")).toBe("true");
  });

  it("submits email with source, detail, and stored UTMs, then shows success status", async () => {
    window.history.replaceState({}, "", "/?utm_source=youtube");
    render(<UtmCapture />);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Confirmation email sent" }), {
        status: 200,
      })
    );

    render(<SubscribeForm source="blog" sourceDetail="my-post" />);
    const input = screen.getByLabelText(/email address/i);
    fireEvent.change(input, { target: { value: "alice@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /subscribe/i }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/check your inbox/i);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/newsletter/subscribe",
      expect.objectContaining({ method: "POST" })
    );
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(payload).toMatchObject({
      email: "alice@example.com",
      website: "",
      source: "blog",
      source_detail: "my-post",
      utm_source: "youtube",
    });
  });

  it("displays accessible alert states for client validation, 409, and 429", async () => {
    render(<SubscribeForm source="homepage" />);
    const input = screen.getByLabelText(/email address/i);
    fireEvent.change(input, { target: { value: "bad-email" } });
    fireEvent.click(screen.getByRole("button", { name: /subscribe/i }));

    const clientErr = await screen.findByRole("alert");
    expect(clientErr.textContent).toMatch(/valid email/i);
    expect(input.getAttribute("aria-invalid")).toBe("true");

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 409 }));
    fireEvent.change(input, { target: { value: "dup@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /subscribe/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/already subscribed/i);
    });

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    fireEvent.click(screen.getByRole("button", { name: /subscribe/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/too many/i);
    });
  });
});

describe("newsletter static status pages", () => {
  it("forces static rendering, noindex robots, and renders without nested <main>", () => {
    expect(confirmedDynamic).toBe("force-static");
    expect(unsubDynamic).toBe("force-static");
    expect(expiredDynamic).toBe("force-static");
    expect(invalidDynamic).toBe("force-static");

    for (const meta of [
      confirmedMetadata,
      unsubMetadata,
      expiredMetadata,
      invalidMetadata,
    ]) {
      expect(meta.robots).toEqual({ index: false, follow: false });
    }

    const pages = [
      <NewsletterConfirmedPage key="c" />,
      <NewsletterUnsubscribedPage key="u" />,
      <NewsletterLinkExpiredPage key="e" />,
      <NewsletterInvalidLinkPage key="i" />,
    ];

    for (const page of pages) {
      const { container, unmount } = render(page);
      expect(container.querySelectorAll("main")).toHaveLength(0);
      unmount();
    }

    render(<NewsletterLinkExpiredPage />);
    expect(screen.getByRole("button", { name: /send a new link/i })).toBeDefined();
    expect(screen.getByLabelText(/email address/i)).toBeDefined();
  });
});
