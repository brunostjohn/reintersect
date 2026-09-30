import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rootSubdomainFor } from "#utils/rootSubdomain";

const STACK_SHARED_URL = "https://shared.feature-a1b2c3.reintersect.local:1355";

const importAppUrl = () => import("#utils/appUrl");

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("IN_PLAYWRIGHT", undefined);
  vi.stubEnv("RUNNING_IN_SST_DEV", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("rootSubdomainFor", () => {
  it.each([
    { resource: "shared", stage: "production", url: "https://shared.reintersect.com" },
    { resource: "shared", stage: "dev", url: "https://dev.shared-internal.corp.reintersect.com" },
    { resource: "api", stage: "production", url: "https://api.reintersect.com" },
    { resource: "api", stage: "dev", url: "https://dev.api-internal.corp.reintersect.com" },
    { resource: "dashboard", stage: "production", url: "https://app.reintersect.com" },
    {
      resource: "dashboard",
      stage: "dev",
      url: "https://dev.dashboard-internal.corp.reintersect.com",
    },
  ] as const)("maps $resource on $stage to $url", ({ resource, stage, url }) => {
    expect(rootSubdomainFor(resource, stage)).toBe(url);
  });
});

describe("shareUrl", () => {
  it("uses the stack's share app origin in development", async () => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("STACK_SHARED_URL", STACK_SHARED_URL);

    const { shareUrl } = await importAppUrl();

    expect(shareUrl).toBe(STACK_SHARED_URL);
  });

  it("falls back to the share app's own dev port outside the stack", async () => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("STACK_SHARED_URL", undefined);

    const { shareUrl } = await importAppUrl();

    expect(shareUrl).toBe("http://localhost:5178");
  });

  it.each([
    { stage: "dev", url: "https://dev.shared-internal.corp.reintersect.com" },
    { stage: "production", url: "https://shared.reintersect.com" },
  ])("derives the $stage share app from APP_STAGE when deployed", async ({ stage, url }) => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("APP_STAGE", stage);
    vi.stubEnv("STACK_SHARED_URL", STACK_SHARED_URL);

    const { shareUrl } = await importAppUrl();

    expect(shareUrl).toBe(url);
  });
});
