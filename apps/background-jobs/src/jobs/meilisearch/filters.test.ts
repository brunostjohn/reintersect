import { describe, expect, it } from "vitest";
import { filterExcludingIds } from "./filters";

describe("filterExcludingIds", () => {
  it("selects every child when the database has none", () => {
    expect(filterExcludingIds('postId = "post-1"', [])).toBe('postId = "post-1"');
  });

  it("selects only stale children when current documents exist", () => {
    expect(filterExcludingIds('postId = "post-1"', ["comment-1", "comment-2"])).toBe(
      'postId = "post-1" AND id NOT IN ["comment-1", "comment-2"]',
    );
  });
});
