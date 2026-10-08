import { describe, expect, it } from "vitest";
import { resolveDevStackCookieDomain, resolveDevStackTrustedOrigins } from "#auth/devStackOrigins";

describe("development stack origins", () => {
  it("scopes LAN cookies and trusted origins to the configured stack", () => {
    const appUrl = "https://dashboard.feature-a1b2c3.reintersect.local:1355";
    const backendUrl = "https://api.feature-a1b2c3.reintersect.local:1355";

    expect(resolveDevStackCookieDomain({ appUrl, backendUrl })).toBe(
      "feature-a1b2c3.reintersect.local",
    );
    expect(resolveDevStackTrustedOrigins({ appUrl, backendUrl })).toEqual([
      appUrl,
      "com.reintersect.desktop://",
      "com.reintersect.mobile://",
      "app://",
      "app://-",
      "exp://",
      "exp://**",
      "exp+reintersect://",
      "exp+reintersect://**",
    ]);
  });

  it("derives distinct cookie domains for distinct stacks", () => {
    const first = resolveDevStackCookieDomain({
      appUrl: "https://dashboard.first-a1b2c3.reintersect.local:1355",
      backendUrl: "https://api.first-a1b2c3.reintersect.local:1355",
    });
    const second = resolveDevStackCookieDomain({
      appUrl: "https://dashboard.second-d4e5f6.reintersect.local:1355",
      backendUrl: "https://api.second-d4e5f6.reintersect.local:1355",
    });

    expect(first).toBe("first-a1b2c3.reintersect.local");
    expect(second).toBe("second-d4e5f6.reintersect.local");
    expect(first).not.toBe(second);
  });

  it.each([
    {
      appUrl: "https://20202-dashboard-abcdef.previews.reintersect.com",
      backendUrl: "https://20202-dashboard-abcdef.previews.reintersect.com/__api",
    },
    {
      appUrl: "https://dashboard.first-a1b2c3.reintersect.localhost:1355",
      backendUrl: "https://api.first-a1b2c3.reintersect.localhost:1355",
    },
    {
      appUrl: "https://dashboard.first-a1b2c3.reintersect.local:1355",
      backendUrl: "https://api.second-d4e5f6.reintersect.local:1355",
    },
    {
      appUrl: "http://dashboard.first-a1b2c3.reintersect.local:1355",
      backendUrl: "https://api.first-a1b2c3.reintersect.local:1355",
    },
    {
      appUrl: "https://dashboard.first-a1b2c3.reintersect.local:1355",
      backendUrl: "https://api.first-a1b2c3.reintersect.local:4433",
    },
    {
      appUrl: "https://dashboard.first-a1b2c3.reintersect.local:4433",
      backendUrl: "https://api.first-a1b2c3.reintersect.local:1355",
    },
    {
      appUrl: "https://dashboard.reintersect.local:1355",
      backendUrl: "https://api.reintersect.local:1355",
    },
  ])("rejects non-isolated origin pairs", (origins) => {
    expect(resolveDevStackCookieDomain(origins)).toBeUndefined();
    expect(resolveDevStackTrustedOrigins(origins)).toBeUndefined();
  });
});
