import { describe, expect, it } from "vitest";
import { isReservedCircleSlug } from "./circleSlug";

describe("isReservedCircleSlug", () => {
  it("reserves all, whatever its case or surrounding space", () => {
    expect(isReservedCircleSlug("all")).toBe(true);
    expect(isReservedCircleSlug("All")).toBe(true);
    expect(isReservedCircleSlug(" ALL ")).toBe(true);
  });

  it("leaves every other slug free", () => {
    expect(isReservedCircleSlug("all-2")).toBe(false);
    expect(isReservedCircleSlug("allhands")).toBe(false);
    expect(isReservedCircleSlug("general")).toBe(false);
  });
});
