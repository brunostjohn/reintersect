import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectUriFor } from "./utils";

const config = vi.hoisted(() => ({
  appUrl: "https://dashboard.demo-123.reintersect.local:1355",
  backendUrl: "https://api.demo-123.reintersect.local:1355",
  dev: true,
}));

vi.mock("#utils/appUrl", () => ({
  get appUrl() {
    return config.appUrl;
  },
  get backendUrl() {
    return config.backendUrl;
  },
}));
vi.mock("#utils/dev", () => ({
  get dev() {
    return config.dev;
  },
}));

beforeEach(() => {
  Object.assign(config, {
    appUrl: "https://dashboard.demo-123.reintersect.local:1355",
    backendUrl: "https://api.demo-123.reintersect.local:1355",
    dev: true,
  });
});

describe("integration callback origins", () => {
  it.each(["Linear", "Github"] as const)(
    "returns %s through the dashboard's cookie-bearing proxy",
    (provider) => {
      expect(redirectUriFor(provider)).toBe(
        `https://dashboard.demo-123.reintersect.local:1355/__api/integrations/${provider.toLowerCase()}/callback`,
      );
    },
  );

  it.each([
    ["https://app.reintersect.com", "https://api.reintersect.com", false],
    [
      "https://staging.dashboard-internal.corp.reintersect.com",
      "https://staging.api-internal.corp.reintersect.com",
      false,
    ],
    ["http://localhost:5173", "http://localhost:3000", true],
    [
      "https://dashboard.demo-123.reintersect.local:1355",
      "https://api.other-456.reintersect.local:1355",
      true,
    ],
    [
      "https://dashboard.demo-123.reintersect.local:1355",
      "https://api.demo-123.reintersect.local:1355",
      false,
    ],
    [
      "https://dashboard.demo-123.reintersect.local.evil:1355",
      "https://api.demo-123.reintersect.local.evil:1355",
      true,
    ],
  ] as const)("preserves the backend callback for %s", (appUrl, backendUrl, dev) => {
    Object.assign(config, { appUrl, backendUrl, dev });
    expect(redirectUriFor("Linear")).toBe(`${backendUrl}/integrations/linear/callback`);
  });
});
