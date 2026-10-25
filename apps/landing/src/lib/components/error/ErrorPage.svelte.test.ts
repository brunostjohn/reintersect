import { cleanup, fireEvent, render, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "./ErrorPage.svelte";

const analytics = vi.hoisted(() => ({
  capture: vi.fn(),
}));

vi.mock("$lib/analytics", () => analytics);

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

class TestObserver {
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();
  readonly unobserve = vi.fn();
}

const stubBrowserObservers = () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: true,
    media,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.stubGlobal("IntersectionObserver", TestObserver);
  vi.stubGlobal("ResizeObserver", TestObserver);
};

const renderPage = (status: number, href = "http://localhost/missing") => {
  const view = render(ErrorPage, { props: { status, href } });
  const main = view.container.querySelector("main");
  if (!main) throw new Error("Expected the error page main region");

  const mark = view.container.querySelector<SVGSVGElement>("svg.scattered-mark");
  if (!mark) throw new Error("Expected the scattered mark");

  return { ...view, main: within(main), mark };
};

beforeEach(stubBrowserObservers);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ErrorPage", () => {
  it("renders the 404 branch and assembles the mark when the home link is hovered", async () => {
    const { main, mark } = renderPage(404);

    expect(main.getByRole("heading", { level: 1, name: "These paths didn't cross." })).toBeTruthy();
    expect(main.getByText("Error 404")).toBeTruthy();
    expect(main.getByText(/The link you followed is probably out of date/)).toBeTruthy();

    const home = main.getByRole("link", { name: "Go to the homepage" });
    const access = main.getByRole("link", { name: "Get early access" });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.className).toBe("error-primary");
    expect(access.getAttribute("href")).toBe("https://app.reintersect.com/auth");
    expect(access.className).toBe("cta-link");
    expect(mark.querySelectorAll("g.scattered-pebble")).toHaveLength(10);
    expect(mark.getAttribute("data-assembled")).toBe("false");

    await fireEvent.pointerEnter(home);

    expect(mark.getAttribute("data-assembled")).toBe("true");
    expect(analytics.capture).toHaveBeenCalledTimes(1);
    expect(analytics.capture).toHaveBeenCalledWith("landing_error_viewed", { status: 404 });
  });

  it("renders the failure branch with a reloading retry and assembles on focus", async () => {
    const { main, mark } = renderPage(500, "http://localhost/broken");

    expect(main.getByRole("heading", { level: 1, name: "This page didn't load." })).toBeTruthy();
    expect(main.getByText("Error 500")).toBeTruthy();
    expect(main.getByText(/Reloading usually fixes it/)).toBeTruthy();

    const retry = main.getByRole("link", { name: "Try again" });
    const home = main.getByRole("link", { name: "Go to the homepage" });
    expect(retry.getAttribute("href")).toBe("http://localhost/broken");
    expect(retry.hasAttribute("data-sveltekit-reload")).toBe(true);
    expect(retry.className).toBe("error-primary");
    expect(home.className).toBe("error-secondary");
    expect(mark.getAttribute("data-assembled")).toBe("false");

    await fireEvent.focus(home);

    expect(mark.getAttribute("data-assembled")).toBe("true");
    expect(analytics.capture).toHaveBeenCalledWith("landing_error_viewed", { status: 500 });
  });

  it("still renders when analytics capture throws", () => {
    analytics.capture.mockImplementation(() => {
      throw new Error("analytics offline");
    });

    const { main } = renderPage(404);

    expect(main.getByRole("heading", { level: 1, name: "These paths didn't cross." })).toBeTruthy();
  });
});
