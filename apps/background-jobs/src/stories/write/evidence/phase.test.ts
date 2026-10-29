import { describe, expect, it } from "@effect/vitest";
import { storyPhaseOfConversation, supportedStoryPhases } from "./phase.ts";

describe("storyPhaseOfConversation", () => {
  it("maps every conversation phase onto a story phase", () => {
    expect(storyPhaseOfConversation("agreed")).toBe("discussing");
    expect(storyPhaseOfConversation("decided")).toBe("doing");
    expect(storyPhaseOfConversation("doing")).toBe("doing");
    expect(storyPhaseOfConversation("done")).toBe("done");
    expect(storyPhaseOfConversation("waiting")).toBe("waiting");
    expect(storyPhaseOfConversation("quiet")).toBe("quiet");
  });
});

describe("supportedStoryPhases", () => {
  it("keeps agreed and decided sources as support instead of dropping them", () => {
    expect(supportedStoryPhases(["agreed", "decided", "decided"])).toStrictEqual([
      "discussing",
      "doing",
    ]);
  });

  it("never counts a quiet source as support", () => {
    expect(supportedStoryPhases(["quiet", "quiet"])).toStrictEqual([]);
    expect(supportedStoryPhases(["quiet", "done"])).toStrictEqual(["done"]);
  });
});
