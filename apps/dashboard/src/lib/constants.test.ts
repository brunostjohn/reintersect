import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/environment", () => ({ dev: false }));

const PORTLESS_DASHBOARD_URL = "https://dashboard.reintersect.localhost:1355/";

describe("dashboard service origins", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_PLAYWRIGHT", "false");
    vi.stubGlobal("location", new URL(PORTLESS_DASHBOARD_URL));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses exact HTTPS Portless origins in a production-compiled browser runtime", async () => {
    const constants = await import("$lib/constants");

    expect(constants.dev).toBe(false);
    expect(constants.localRuntime).toBe(true);
    expect(constants.DASHBOARD_URL).toBe("https://dashboard.reintersect.localhost:1355");
    expect(constants.API_URL).toBe("https://api.reintersect.localhost:1355");
    expect(constants.ZERO_URL).toBe("https://zero.reintersect.localhost:1355");
    expect(constants.MEILISEARCH_URL).toBe("https://search.reintersect.localhost:1355");
  });

  it.each([
    "https://dashboard.reintersect.localhost/",
    "https://dashboard.reintersect.localhost:4433/",
  ])("rejects the unapproved Portless origin %s", async (origin) => {
    vi.stubGlobal("location", new URL(origin));

    const constants = await import("$lib/constants");

    expect(constants.localRuntime).toBe(false);
    expect(constants.API_URL).not.toContain("reintersect.localhost");
  });
});

describe("theme bootstrap coupling", () => {
  // app.html cannot import anything, so it hardcodes the mode storage key. If the two
  // drift apart, the pre-paint bootstrap and ModeWatcher read different keys — which
  // surfaces as a flash of the wrong theme on every cold load, not as a build failure.
  it("keeps the app.html bootstrap on MODE_STORAGE_KEY", async () => {
    const { MODE_STORAGE_KEY } = await import("$lib/constants");
    const appHtml = readFileSync(new URL("../app.html", import.meta.url), "utf8");

    expect(appHtml).toContain(`"${MODE_STORAGE_KEY}"`);
  });
});
