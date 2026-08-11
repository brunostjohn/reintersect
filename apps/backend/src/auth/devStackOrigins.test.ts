import { describe, expect, it } from "vitest";
import { resolveDevStackCookieDomain, resolveDevStackTrustedOrigins } from "#auth/devStackOrigins";

describe("development stack origins", () => {
  it("scopes cookies to one stack's shared service parent", () => {
    expect(
      resolveDevStackCookieDomain({
        appUrl: "https://dashboard.feature-a1b2c3.reintersect.localhost:1355",
        backendUrl: "https://api.feature-a1b2c3.reintersect.localhost:1355",
      }),
    ).toBe("feature-a1b2c3.reintersect.localhost");
  });

  it("trusts only the configured stack dashboard among web origins", () => {
    const appUrl = "https://dashboard.feature-a1b2c3.reintersect.localhost:1355";
    const trustedOrigins = resolveDevStackTrustedOrigins({
      appUrl,
      backendUrl: "https://api.feature-a1b2c3.reintersect.localhost:1355",
    });

    expect(trustedOrigins).toContain(appUrl);
    expect(trustedOrigins).not.toContain("http://localhost:5173");
    expect(trustedOrigins).not.toContain(
      "https://dashboard.other-d4e5f6.reintersect.localhost:1355",
    );
  });

  it("derives distinct cookie domains for distinct stacks", () => {
    const first = resolveDevStackCookieDomain({
      appUrl: "https://dashboard.first-a1b2c3.reintersect.localhost:1355",
      backendUrl: "https://api.first-a1b2c3.reintersect.localhost:1355",
    });
    const second = resolveDevStackCookieDomain({
      appUrl: "https://dashboard.second-d4e5f6.reintersect.localhost:1355",
      backendUrl: "https://api.second-d4e5f6.reintersect.localhost:1355",
    });

    expect(first).toBe("first-a1b2c3.reintersect.localhost");
    expect(second).toBe("second-d4e5f6.reintersect.localhost");
    expect(first).not.toBe(second);
  });

  it.each([
    {
      appUrl: "https://dashboard.first-a1b2c3.reintersect.localhost:1355",
      backendUrl: "https://api.second-d4e5f6.reintersect.localhost:1355",
    },
    {
      appUrl: "http://dashboard.first-a1b2c3.reintersect.localhost:1355",
      backendUrl: "http://api.first-a1b2c3.reintersect.localhost:1355",
    },
    {
      appUrl: "https://dashboard.reintersect.localhost:1355",
      backendUrl: "https://api.reintersect.localhost:1355",
    },
  ])("rejects non-isolated origin pairs", (origins) => {
    expect(resolveDevStackCookieDomain(origins)).toBeUndefined();
  });
});
