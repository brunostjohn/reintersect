import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { resolveGoogleOAuthProxyPlugin, usesGoogleOAuthProxy } from "#auth/googleOAuthProxy";

const currentURL = "https://api.mystack.reintersect.local:1355";

describe("Google OAuth proxy plugin", () => {
  it.each([
    { development: false, label: "production", stage: "production" },
    { development: false, label: "staging", stage: "staging" },
  ])("stays off in $label", ({ development, stage }) => {
    expect(usesGoogleOAuthProxy({ development, stage })).toBe(false);
    expect(
      resolveGoogleOAuthProxyPlugin({ currentURL, development, secret: undefined, stage }),
    ).toStrictEqual(Option.none());
  });

  it.each([
    { development: true, label: "local development", stage: "local-dev" },
    { development: false, label: "the deployed dev backend", stage: "dev" },
  ])("proxies through the deployed dev backend for $label", ({ development, stage }) => {
    const plugin = Option.getOrThrow(
      resolveGoogleOAuthProxyPlugin({ currentURL, development, secret: "proxy-secret", stage }),
    );

    expect(plugin.id).toBe("oauth-proxy");
    expect(plugin.options).toMatchObject({
      currentURL,
      productionURL: "https://dev.api-internal.corp.reintersect.com",
      secret: "proxy-secret",
    });
  });

  it("refuses to boot without the shared proxy secret", () => {
    expect(() =>
      resolveGoogleOAuthProxyPlugin({
        currentURL,
        development: true,
        secret: undefined,
        stage: "local-dev",
      }),
    ).toThrow(/GOOGLE_OAUTH_PROXY_SECRET/u);
  });
});
