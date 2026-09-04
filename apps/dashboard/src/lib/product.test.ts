import { afterEach, describe, expect, it, vi } from "vitest";
import { getProduct, productHeaders } from "$lib/product";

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
