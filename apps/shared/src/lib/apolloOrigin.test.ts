import { describe, expect, it } from "vitest";
import { apolloOriginFor, resolveApolloOrigin } from "#apollo-origin";

describe("apolloOriginFor", () => {
  it.each([
    ["production", "https://apollo.cdn.reintersect.com"],
    ["dev", "https://dev.apollo.cdn-internal.corp.reintersect.com"],
    ["", "https://local-dev.apollo.cdn-internal.corp.reintersect.com"],
  ])("names the image CDN for the %o stage", (stage, origin) => {
    expect(apolloOriginFor(stage)).toBe(origin);
  });
});

describe("resolveApolloOrigin", () => {
  it("prefers APOLLO_ORIGIN over the stage's CDN", () => {
    expect(
      resolveApolloOrigin({
        apolloOrigin: "https://apollo.cdn.test",
        deploymentEnvironment: "production",
      }),
    ).toBe("https://apollo.cdn.test");
  });

  it.each([undefined, ""])("falls back to the stage's CDN when APOLLO_ORIGIN is %o", (unset) => {
    expect(resolveApolloOrigin({ apolloOrigin: unset, deploymentEnvironment: "dev" })).toBe(
      "https://dev.apollo.cdn-internal.corp.reintersect.com",
    );
    expect(resolveApolloOrigin({ apolloOrigin: unset, deploymentEnvironment: undefined })).toBe(
      "https://local-dev.apollo.cdn-internal.corp.reintersect.com",
    );
  });
});
