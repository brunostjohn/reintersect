import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { storyGateFailure } from "./storyGateFailure";

describe("storyGateFailure", () => {
  it("tells the person when text couldn't be made private, whatever the reason", () => {
    expect(storyGateFailure({ _tag: "narrow" })).toBe(m.stories_page_gate_failed());
    expect(storyGateFailure({ _tag: "narrow" })).toBe("Couldn't make this private. Try again.");
  });

  it("tells the person when private text couldn't be shown to everyone", () => {
    expect(storyGateFailure({ _tag: "widen" })).toBe(m.stories_page_gate_widen_failed());
    expect(storyGateFailure({ _tag: "widen" })).toBe("Couldn't show this to everyone. Try again.");
  });
});
