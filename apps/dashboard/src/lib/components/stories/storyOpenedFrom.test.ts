import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { storyOpenedFrom, storyReferenceHref, withoutStoryOpenedFrom } from "./storyOpenedFrom";

describe("storyOpenedFrom", () => {
  it("marks a story link opened from a reference and reads the mark back", () => {
    const href = storyReferenceHref("/stories/story-1");

    expect(href).toBe("/stories/story-1?from=reference");
    expect(storyOpenedFrom(new URL(href, "https://app.reintersect.com").searchParams)).toEqual(
      Option.some("reference"),
    );
  });

  it("ignores links without the mark or with an unknown one", () => {
    expect(Option.isNone(storyOpenedFrom(new URLSearchParams()))).toBe(true);
    expect(Option.isNone(storyOpenedFrom(new URLSearchParams("from=sidebar")))).toBe(true);
  });

  it("drops the mark and keeps everything else in the address", () => {
    const url = new URL("https://app.reintersect.com/stories/story-1?from=reference&q=x#block-a");

    expect(withoutStoryOpenedFrom(url).href).toBe(
      "https://app.reintersect.com/stories/story-1?q=x#block-a",
    );
    expect(url.searchParams.get("from")).toBe("reference");
  });
});
