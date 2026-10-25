import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrimaryCta from "./PrimaryCta.svelte";

const events = vi.hoisted(() => ({
  captureCtaClicked: vi.fn(),
}));

vi.mock("$lib/analytics/landing-events", () => events);

const settleClick = vi.fn((event: MouseEvent) => {
  const prevented = event.defaultPrevented;
  event.preventDefault();
  return prevented;
});

afterEach(() => {
  cleanup();
  document.removeEventListener("click", settleClick);
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
});

describe("PrimaryCta", () => {
  it("links to signup when the visit carries nothing to forward", async () => {
    const view = render(PrimaryCta, { props: { surface: "hero" } });
    await tick();

    const link = view.getByRole("link", { name: "Get early access" });
    expect(link.getAttribute("href")).toBe("https://app.reintersect.com/auth");
    expect(link.dataset.tone).toBe("primary");
  });

  it("forwards the invite code and utm parameters after hydration", async () => {
    window.history.replaceState(null, "", "/?ref=FATHOM42&utm_source=linkedin&gclid=abc");

    const view = render(PrimaryCta, { props: { surface: "hero" } });
    await tick();

    expect(view.getByRole("link", { name: "Get early access" }).getAttribute("href")).toBe(
      "https://app.reintersect.com/auth?code=FATHOM42&utm_source=linkedin",
    );
  });

  it("captures the click without blocking navigation", async () => {
    document.addEventListener("click", settleClick);

    const view = render(PrimaryCta, {
      props: { surface: "compare", label: "Bring your Slack history" },
    });
    await fireEvent.click(view.getByRole("link", { name: "Bring your Slack history" }));

    expect(events.captureCtaClicked).toHaveBeenCalledWith({
      surface: "compare",
      destination: "signup",
    });
    expect(settleClick).toHaveReturnedWith(false);
  });

  it("renders the link variant for secondary placements", () => {
    const view = render(PrimaryCta, { props: { surface: "error", variant: "link" } });

    expect(view.getByRole("link", { name: "Get early access" }).className).toBe("cta-link");
  });
});
