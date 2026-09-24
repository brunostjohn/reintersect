import { afterEach, describe, expect, it, vi } from "vitest";
import { wrapApollo } from "$lib/utils";

describe("wrapApollo", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefixes a stored key with the production CDN origin", () => {
    vi.stubEnv("APP_DEPLOYMENT_ENV", "production");

    expect(wrapApollo("userProfiles/u1/avatar.png")).toBe(
      "https://apollo.cdn.reintersect.com/userProfiles/u1/avatar.png",
    );
  });

  it("prefixes a stored key with the stage CDN origin outside production", () => {
    vi.stubEnv("APP_DEPLOYMENT_ENV", "dev");

    expect(wrapApollo("userProfiles/u1/avatar.png")).toBe(
      "https://dev.apollo.cdn-internal.corp.reintersect.com/userProfiles/u1/avatar.png",
    );
  });

  it("returns an absolute URL unchanged instead of prefixing it again", () => {
    vi.stubEnv("APP_DEPLOYMENT_ENV", "dev");
    const cdnUrl =
      "https://dev.apollo.cdn-internal.corp.reintersect.com/userProfiles/u1/avatar.png";
    const externalUrl = "https://lh3.googleusercontent.com/a/photo";

    expect(wrapApollo(cdnUrl)).toBe(cdnUrl);
    expect(wrapApollo(externalUrl)).toBe(externalUrl);
  });

  it("returns undefined for a missing key", () => {
    expect(wrapApollo(null)).toBeUndefined();
    expect(wrapApollo(undefined)).toBeUndefined();
    expect(wrapApollo("")).toBeUndefined();
  });
});
