import { describe, expect, it } from "vitest";
import { CITATIONS, SAM, SOURCE_TEXT, SOURCE_TITLE } from "./fixtures";

describe("source citation", () => {
  it("quotes the exact post shown by its destination", () => {
    expect(CITATIONS.engineering).toEqual({
      title: SOURCE_TITLE,
      author: SAM,
      timestamp: "Tuesday",
      action: "posted",
      text: SOURCE_TEXT,
    });
  });
});
