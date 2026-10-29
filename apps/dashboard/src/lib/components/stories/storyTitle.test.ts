import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { storyDisplayTitle } from "./storyTitle";

describe("storyDisplayTitle", () => {
  it("trims a title and names an untitled story", () => {
    expect(storyDisplayTitle("  Mobile app ")).toBe("Mobile app");
    expect(storyDisplayTitle("   ")).toBe(m.stories_untitled());
  });
});
