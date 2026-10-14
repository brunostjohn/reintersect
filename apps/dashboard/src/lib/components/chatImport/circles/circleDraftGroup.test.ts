import { HashSet } from "effect";
import { describe, expect, it } from "vitest";
import { uniqueSlug } from "./circleDraftGroup";

describe("uniqueSlug", () => {
  it("never proposes the reserved all slug", () => {
    expect(uniqueSlug("All", HashSet.empty())).toBe("all-2");
    expect(uniqueSlug("all", HashSet.make("all-2"))).toBe("all-3");
  });

  it("keeps names that only start with all", () => {
    expect(uniqueSlug("All hands", HashSet.empty())).toBe("all-hands");
  });

  it("suffixes a slug the import already took", () => {
    expect(uniqueSlug("Launch", HashSet.make("launch"))).toBe("launch-2");
  });
});
