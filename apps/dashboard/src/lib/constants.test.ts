import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/environment", () => ({ dev: false }));

const STACK_SLUG = "feature-work-a1b2c3";
const PORTLESS_DASHBOARD_URL = `https://dashboard.${STACK_SLUG}.reintersect.local:1355/`;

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
    expect(constants.DASHBOARD_URL).toBe(`https://dashboard.${STACK_SLUG}.reintersect.local:1355`);
    expect(constants.API_URL).toBe(`https://dashboard.${STACK_SLUG}.reintersect.local:1355/__api`);
    expect(constants.ZERO_URL).toBe(
      `https://dashboard.${STACK_SLUG}.reintersect.local:1355/__zero`,
    );
    expect(constants.MEILISEARCH_URL).toBe(`https://search.${STACK_SLUG}.reintersect.local:1355`);
    expect(constants.SHARE_URL).toBe(`https://shared.${STACK_SLUG}.reintersect.local:1355`);
  });

  it.each([
    { environment: "production", shareUrl: "https://shared.reintersect.com" },
    { environment: "dev", shareUrl: "https://dev.shared-internal.corp.reintersect.com" },
  ])(
    "derives the $environment share app from the deployment",
    async ({ environment, shareUrl }) => {
      vi.stubEnv("APP_DEPLOYMENT_ENV", environment);
      vi.stubGlobal("location", new URL("https://app.reintersect.com/"));

      const constants = await import("$lib/constants");

      expect(constants.SHARE_URL).toBe(shareUrl);
    },
  );

  it.each([
    `https://dashboard.${STACK_SLUG}.reintersect.local/`,
    `https://dashboard.${STACK_SLUG}.reintersect.localhost:1355/`,
    `http://dashboard.${STACK_SLUG}.reintersect.local:1355/`,
    `https://dashboard.${STACK_SLUG}.reintersect.local:4433/`,
    "https://dashboard.reintersect.local:1355/",
    "https://dashboard.bad_slug.reintersect.local:1355/",
  ])("rejects the unapproved Portless origin %s", async (origin) => {
    vi.stubGlobal("location", new URL(origin));

    const constants = await import("$lib/constants");

    expect(constants.localRuntime).toBe(false);
    expect(constants.API_URL).not.toContain("reintersect.local");
  });

  it("uses exact-domain sandbox preview service proxies outside Playwright", async () => {
    const dashboard = "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com";
    vi.stubEnv("VITE_SANDBOX_PREVIEW", "true");
    vi.stubEnv("VITE_STACK_BACKEND_URL", `${dashboard}/__api`);
    vi.stubEnv("VITE_STACK_DASHBOARD_URL", dashboard);
    vi.stubEnv("VITE_STACK_MEILISEARCH_URL", `${dashboard}/__search`);
    vi.stubEnv("VITE_STACK_ZERO_URL", `${dashboard}/__zero`);
    vi.stubGlobal("location", new URL(dashboard));

    const constants = await import("$lib/constants");

    expect(constants.API_URL).toBe(`${dashboard}/__api`);
    expect(constants.DASHBOARD_URL).toBe(dashboard);
    expect(constants.MEILISEARCH_URL).toBe(`${dashboard}/__search`);
    expect(constants.ZERO_URL).toBe(`${dashboard}/__zero`);
  });

  it("uses controller-provided browser URLs for a nonzero Playwright slot", async () => {
    vi.stubEnv("VITE_PLAYWRIGHT", "true");
    vi.stubEnv("VITE_STACK_BACKEND_URL", "http://127.0.0.1:20250");
    vi.stubEnv("VITE_STACK_DASHBOARD_URL", "http://127.0.0.1:20252");
    vi.stubEnv("VITE_STACK_MEILISEARCH_URL", "http://127.0.0.1:20262");
    vi.stubEnv("VITE_STACK_ZERO_URL", "http://127.0.0.1:20263");
    vi.stubGlobal("location", new URL("http://127.0.0.1:20252"));

    const constants = await import("$lib/constants");

    expect(constants.API_URL).toBe("http://127.0.0.1:20250");
    expect(constants.DASHBOARD_URL).toBe("http://127.0.0.1:20252");
    expect(constants.MEILISEARCH_URL).toBe("http://127.0.0.1:20262");
    expect(constants.ZERO_URL).toBe("http://127.0.0.1:20263");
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
