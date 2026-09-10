import { afterEach, describe, expect, it, vi } from "vitest";

describe("editor service origins", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the dashboard's same-origin API proxy for editor assets", async () => {
    vi.resetModules();
    vi.stubGlobal("window", {
      location: new URL("https://dashboard.feature-a1b2c3.reintersect.local:1355"),
    });

    const { API_URL, getAssetUrl } = await import("./utils");

    expect(API_URL).toBe("https://dashboard.feature-a1b2c3.reintersect.local:1355/__api");
    expect(getAssetUrl("image", "asset-id")).toBe(
      "https://dashboard.feature-a1b2c3.reintersect.local:1355/__api/asset/image/asset-id",
    );
  });

  it("uses the controller-provided backend URL for Playwright", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_PLAYWRIGHT", "true");
    vi.stubEnv("VITE_STACK_BACKEND_URL", "http://127.0.0.1:20250");
    vi.stubGlobal("window", { location: new URL("http://127.0.0.1:20252") });

    const { API_URL } = await import("./utils");

    expect(API_URL).toBe("http://127.0.0.1:20250");
  });

  it.each([
    "http://dashboard.feature-a1b2c3.reintersect.local:1355",
    "https://dashboard.feature-a1b2c3.reintersect.local:4433",
    "https://dashboard.feature-a1b2c3.reintersect.localhost:1355",
    "https://dashboard.reintersect.local:1355",
  ])("does not derive a dashboard API proxy from %s", async (origin) => {
    vi.resetModules();
    vi.stubEnv("VITE_STACK_BACKEND_URL", "http://127.0.0.1:20250");
    vi.stubGlobal("window", { location: new URL(origin) });

    const { API_URL } = await import("./utils");

    expect(API_URL).toBe("http://127.0.0.1:20250");
  });
});
