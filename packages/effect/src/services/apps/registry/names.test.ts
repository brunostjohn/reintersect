import { describe, expect, it } from "@effect/vitest";
import { isReservedAppSlug } from "#services/apps/registry/names";

describe("isReservedAppSlug", () => {
  it("reserves hosts that read as Reintersect's own pages", () => {
    expect(isReservedAppSlug("login")).toBe(true);
    expect(isReservedAppSlug("support")).toBe(true);
    expect(isReservedAppSlug("www")).toBe(true);
    expect(isReservedAppSlug("reintersect-billing")).toBe(true);
    expect(isReservedAppSlug("linear-sync")).toBe(false);
    expect(isReservedAppSlug("login-helper")).toBe(false);
    expect(isReservedAppSlug("my-reintersect-app")).toBe(false);
  });
});
