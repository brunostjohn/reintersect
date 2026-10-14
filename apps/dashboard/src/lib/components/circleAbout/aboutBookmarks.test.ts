import { describe, expect, it } from "vitest";
import { bookmarkLinkCount } from "./aboutBookmarks";

describe("bookmarkLinkCount", () => {
  it("counts links, not the folders that hold them", () => {
    expect(bookmarkLinkCount([{ kind: "folder" }, { kind: "link" }, { kind: "link" }])).toBe(2);
    expect(bookmarkLinkCount([])).toBe(0);
  });
});
