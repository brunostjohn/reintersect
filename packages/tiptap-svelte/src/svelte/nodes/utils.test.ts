import { afterEach, describe, expect, it, vi } from "vitest";

describe("editor service origins", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the scoped API sibling for editor asset URLs", async () => {
    vi.resetModules();
    vi.stubGlobal("window", {
      location: new URL("https://dashboard.feature-a1b2c3.reintersect.localhost:1355"),
    });

    const { API_URL, getAssetUrl } = await import("./utils");

    expect(API_URL).toBe("https://api.feature-a1b2c3.reintersect.localhost:1355");
    expect(getAssetUrl("image", "asset-id")).toBe(
      "https://api.feature-a1b2c3.reintersect.localhost:1355/asset/image/asset-id",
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
});
