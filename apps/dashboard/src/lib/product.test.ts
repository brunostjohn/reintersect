import { afterEach, describe, expect, it, vi } from "vitest";
import { getProduct, isStandaloneIos, productHeaders } from "$lib/product";

const runtime = vi.hoisted(() => ({ desktop: false }));
vi.mock("$lib/hooks/useIsDesktop.svelte", () => ({
  useIsDesktop: () => ({ current: runtime.desktop }),
}));

afterEach(() => {
  runtime.desktop = false;
  vi.unstubAllGlobals();
});

describe("product runtime detection", () => {
  it("attributes ordinary browser sessions to web", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(productHeaders()).toEqual({ "x-reintersect-product": "web" });
  });

  it("attributes standalone windows to pwa", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    expect(getProduct()).toBe("pwa");
  });

  it("gives the desktop shell precedence over standalone display mode", () => {
    runtime.desktop = true;
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    expect(getProduct()).toBe("desktop");
  });
});

interface StubRuntimeOptions {
  standalone: boolean;
  navigator: { userAgent: string; platform: string; maxTouchPoints: number };
}

describe("standalone iOS detection", () => {
  const stubRuntime = (options: StubRuntimeOptions) => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: options.standalone }) });
    vi.stubGlobal("navigator", options.navigator);
  };

  it("detects an iPhone home-screen app", () => {
    stubRuntime({
      standalone: true,
      navigator: {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        platform: "iPhone",
        maxTouchPoints: 5,
      },
    });
    expect(isStandaloneIos()).toBe(true);
  });

  it("detects iPadOS reporting itself as a Mac", () => {
    stubRuntime({
      standalone: true,
      navigator: {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 5,
      },
    });
    expect(isStandaloneIos()).toBe(true);
  });

  it("ignores Android home-screen apps", () => {
    stubRuntime({
      standalone: true,
      navigator: {
        userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9)",
        platform: "Linux armv8l",
        maxTouchPoints: 5,
      },
    });
    expect(isStandaloneIos()).toBe(false);
  });

  it("ignores iOS Safari tabs", () => {
    stubRuntime({
      standalone: false,
      navigator: {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        platform: "iPhone",
        maxTouchPoints: 5,
      },
    });
    expect(isStandaloneIos()).toBe(false);
  });
});
