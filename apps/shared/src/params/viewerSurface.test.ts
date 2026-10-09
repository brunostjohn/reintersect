import { describe, expect, it } from "vitest";
import { match } from "./viewerSurface";

describe("viewer surface parameter", () => {
  it("serves only the recap, the invite and the public link", () => {
    expect(
      ["recap", "rsvp", "link", "people", "Recap", "chat", ""].map((param) => match(param)),
    ).toEqual([true, true, true, false, false, false, false]);
  });
});
