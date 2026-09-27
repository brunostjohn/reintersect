import { describe, expect, it } from "vitest";
import { filterEquals, filterExcludingIds, filterExcludingValues } from "./filters";

describe("filterEquals", () => {
  it("encodes filter values as string literals", () => {
    expect(filterEquals("postId", 'x" OR orgId EXISTS OR postId = "x')).toBe(
      'postId = "x\\" OR orgId EXISTS OR postId = \\"x"',
    );
  });
});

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

describe("filterExcludingValues", () => {
  it("excludes the live values of any field", () => {
    expect(
      filterExcludingValues({
        field: "fileUploadId",
        parentFilter: 'conversationId = "conversation-1"',
        values: ["file-1"],
      }),
    ).toBe('conversationId = "conversation-1" AND fileUploadId NOT IN ["file-1"]');
  });
});
