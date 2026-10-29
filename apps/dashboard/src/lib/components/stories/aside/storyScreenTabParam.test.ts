import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  initialStoryScreenTab,
  otherStoryScreenTab,
  storyScreenTabFrom,
  withStoryScreenTab,
} from "./storyScreenTabParam";

const STORY_URL = "https://app.reintersect.com/stories/story-1";

describe("storyScreenTabFrom", () => {
  it("reads a context deep link and ignores anything else", () => {
    expect(storyScreenTabFrom(new URLSearchParams("tab=context"))).toEqual(Option.some("context"));
    expect(storyScreenTabFrom(new URLSearchParams("tab=people"))).toEqual(Option.none());
    expect(storyScreenTabFrom(new URLSearchParams(""))).toEqual(Option.none());
  });
});

describe("withStoryScreenTab", () => {
  it("links to the context tab and drops the param for the story tab", () => {
    const context = withStoryScreenTab(new URL(`${STORY_URL}?from=list`), "context");

    expect(context.searchParams.get("tab")).toBe("context");
    expect(context.searchParams.get("from")).toBe("list");
    expect(withStoryScreenTab(context, "story").searchParams.has("tab")).toBe(false);
  });
});

describe("initialStoryScreenTab", () => {
  it("prefers the link, then what this session chose, then the story", () => {
    expect(initialStoryScreenTab({ linked: Option.some("story"), stored: "context" })).toBe(
      "story",
    );
    expect(initialStoryScreenTab({ linked: Option.none(), stored: "context" })).toBe("context");
    expect(initialStoryScreenTab({ linked: Option.none(), stored: "bogus" })).toBe("story");
    expect(initialStoryScreenTab({ linked: Option.none(), stored: null })).toBe("story");
  });
});

describe("otherStoryScreenTab", () => {
  it("flips between the two tabs", () => {
    expect(otherStoryScreenTab("story")).toBe("context");
    expect(otherStoryScreenTab("context")).toBe("story");
  });
});
