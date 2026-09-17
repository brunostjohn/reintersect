import { describe, expect, it } from "vitest";
import { resolveAuthCookiePrefix } from "#auth/authCookiePrefix";

describe("Better Auth cookie prefixes", () => {
  it.each([
    {
      development: false,
      expected: "reintersect",
      label: "production",
      stage: "production",
    },
    {
      development: false,
      expected: "reintersect-staging",
      label: "staging",
      stage: "staging",
    },
    {
      development: true,
      expected: "reintersect-localdev",
      label: "ordinary local development",
      stage: "local-dev",
    },
    {
      development: true,
      expected: "reintersect-localdev",
      label: "sandbox development",
      stage: "sandbox",
    },
  ])("uses the $label namespace", ({ development, expected, stage }) => {
    expect(resolveAuthCookiePrefix({ development, stage })).toBe(expected);
  });

  it("keeps non-production deployments out of the production namespace", () => {
    expect(resolveAuthCookiePrefix({ development: false, stage: "preview" })).toBe(
      "reintersect-staging",
    );
  });
});
