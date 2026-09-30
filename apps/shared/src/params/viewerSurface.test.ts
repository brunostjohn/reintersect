import { describe, expect, it } from "vitest";
import { match } from "./viewerSurface";

describe("viewer surface parameter", () => {
  it("serves only the recap and the invite", () => {
    expect(["recap", "rsvp", "people", "Recap", ""].map((param) => match(param))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
