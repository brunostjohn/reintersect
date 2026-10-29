import type { StoryGuidanceLine } from "./types";
import {
  STORY_GUIDANCE_FULL_MESSAGE,
  STORY_GUIDANCE_MAX_CHARS,
  STORY_GUIDANCE_MAX_LINES,
  STORY_GUIDANCE_TEXT_MAX_LENGTH,
  STORY_UNAVAILABLE_MESSAGE,
} from "@reintersect/zero/mutations";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  isStoryGuidanceFull,
  storyGuidanceAddable,
  storyGuidanceAddLimit,
  storyGuidanceCredit,
  storyGuidanceEditLimit,
  storyGuidanceGroups,
  storyGuidanceMemberIds,
  storyGuidanceRemaining,
  storyGuidanceSaveable,
  storyGuidanceStatus,
} from "./storyGuidance";

const DESIGN_GATE = "circle:team-design";

const line = (overrides: Partial<StoryGuidanceLine> & Pick<StoryGuidanceLine, "id">) =>
  ({
    gateKey: "story",
    kind: "instruction",
    text: "Lead with what changed.",
    authorKind: "agent",
    authorMemberId: null,
    editedByMemberId: null,
    ...overrides,
  }) satisfies StoryGuidanceLine;

describe("storyGuidanceGroups", () => {
  it("puts lines everyone can see first and keeps each gate's lines in their order", () => {
    const groups = storyGuidanceGroups([
      line({ id: "design-1", gateKey: DESIGN_GATE }),
      line({ id: "story-1" }),
      line({ id: "design-2", gateKey: DESIGN_GATE }),
      line({ id: "story-2" }),
    ]);

    expect(groups.map(({ key, gate }) => ({ key, gate }))).toEqual([
      { key: "story", gate: null },
      { key: DESIGN_GATE, gate: DESIGN_GATE },
    ]);
    expect(groups.map(({ lines }) => lines.map(({ id }) => id))).toEqual([
      ["story-1", "story-2"],
      ["design-1", "design-2"],
    ]);
  });

  it("counts each gate's characters the way they're stored", () => {
    const [group] = storyGuidanceGroups([
      line({ id: "a", text: "Twelve chars" }),
      line({ id: "b", text: "abc " }),
    ]);

    expect(group?.chars).toBe("Twelve chars".length + 4);
  });

  it("always offers the lines everyone can see, even with only gated lines or none", () => {
    expect(storyGuidanceGroups([])).toEqual([{ key: "story", gate: null, lines: [], chars: 0 }]);
    expect(
      storyGuidanceGroups([line({ id: "design-1", gateKey: DESIGN_GATE })]).map(({ key }) => key),
    ).toEqual(["story", DESIGN_GATE]);
  });
});

describe("storyGuidanceAddLimit", () => {
  const lines = (count: number) =>
    Array.makeBy(count, (index) => line({ id: `line-${index}`, text: "x" }));

  it("leaves room for what the gate's budget still holds", () => {
    expect(storyGuidanceAddLimit({ lines: lines(3), chars: STORY_GUIDANCE_MAX_CHARS - 30 })).toBe(
      30,
    );
  });

  it("never offers more than one line may hold", () => {
    expect(storyGuidanceAddLimit({ lines: lines(1), chars: 1 })).toBe(
      STORY_GUIDANCE_TEXT_MAX_LENGTH,
    );
  });

  it("has no room once the gate holds the most lines or characters", () => {
    expect(storyGuidanceAddLimit({ lines: lines(STORY_GUIDANCE_MAX_LINES), chars: 12 })).toBe(0);
    expect(storyGuidanceAddLimit({ lines: lines(4), chars: STORY_GUIDANCE_MAX_CHARS })).toBe(0);
  });
});

describe("storyGuidanceAddable", () => {
  it("adds to the lines everyone can see and to any gate it can read", () => {
    const [everyone, design] = storyGuidanceGroups([line({ id: "a", gateKey: DESIGN_GATE })]);

    expect(everyone && storyGuidanceAddable(everyone)).toBe(true);
    expect(design && storyGuidanceAddable(design)).toBe(true);
    expect(storyGuidanceAddable({ key: "not-a-gate", gate: null })).toBe(false);
  });
});

describe("isStoryGuidanceFull", () => {
  it("recognises the mutator refusing a full gate", () => {
    expect(
      isStoryGuidanceFull({
        type: "app",
        message: STORY_GUIDANCE_FULL_MESSAGE,
        details: { _tag: "InvalidArgumentException", message: STORY_GUIDANCE_FULL_MESSAGE },
      }),
    ).toBe(true);
  });

  it("leaves every other failure to the error toast", () => {
    expect(isStoryGuidanceFull({ type: "app", message: STORY_UNAVAILABLE_MESSAGE })).toBe(false);
    expect(isStoryGuidanceFull(new Error(STORY_GUIDANCE_FULL_MESSAGE))).toBe(false);
  });
});

describe("storyGuidanceEditLimit", () => {
  it("leaves room for the rest of the gate's budget", () => {
    expect(storyGuidanceEditLimit({ group: { chars: 1180 }, text: "x".repeat(236) })).toBe(
      STORY_GUIDANCE_MAX_CHARS - (1180 - 236),
    );
  });

  it("never allows more than one line may hold", () => {
    expect(storyGuidanceEditLimit({ group: { chars: 20 }, text: "x".repeat(20) })).toBe(
      STORY_GUIDANCE_TEXT_MAX_LENGTH,
    );
  });

  it("never goes below zero when the gate is already over budget", () => {
    expect(storyGuidanceEditLimit({ group: { chars: 1500 }, text: "x".repeat(10) })).toBe(0);
  });
});

describe("storyGuidanceSaveable", () => {
  it("needs text that fits the limit once trimmed", () => {
    expect(storyGuidanceSaveable({ draft: "   ", limit: 40 })).toBe(false);
    expect(storyGuidanceSaveable({ draft: "x".repeat(41), limit: 40 })).toBe(false);
    expect(storyGuidanceSaveable({ draft: `  ${"x".repeat(40)}  `, limit: 40 })).toBe(true);
  });

  it("counts what's left on trimmed text", () => {
    expect(storyGuidanceRemaining({ draft: "  abc  ", limit: 10 })).toBe(7);
    expect(storyGuidanceRemaining({ draft: "x".repeat(12), limit: 10 })).toBe(-2);
  });
});

describe("storyGuidanceCredit", () => {
  it("credits Reintersect for a distilled line", () => {
    expect(storyGuidanceCredit(line({ id: "a" }))).toEqual({ authorId: null, editorId: null });
  });

  it("credits the person and leaves out an edit they made themselves", () => {
    expect(
      storyGuidanceCredit(
        line({
          id: "a",
          authorKind: "person",
          authorMemberId: "member-ada",
          editedByMemberId: "member-ada",
        }),
      ),
    ).toEqual({ authorId: "member-ada", editorId: null });
  });

  it("names someone else who edited the line", () => {
    expect(
      storyGuidanceCredit(
        line({
          id: "a",
          authorKind: "person",
          authorMemberId: "member-ada",
          editedByMemberId: "member-bo",
        }),
      ),
    ).toEqual({ authorId: "member-ada", editorId: "member-bo" });
  });
});

describe("storyGuidanceMemberIds", () => {
  it("lists each author and editor once and skips distilled lines", () => {
    expect(
      storyGuidanceMemberIds([
        line({ id: "a" }),
        line({ id: "b", authorKind: "person", authorMemberId: "member-ada" }),
        line({
          id: "c",
          authorKind: "person",
          authorMemberId: "member-ada",
          editedByMemberId: "member-bo",
        }),
      ]),
    ).toEqual(["member-ada", "member-bo"]);
  });
});

describe("storyGuidanceStatus", () => {
  const known = { failed: false, linesKnown: true, namesKnown: true };

  it("waits for the lines and their authors", () => {
    expect(storyGuidanceStatus({ ...known, linesKnown: false, lineCount: 0 })).toBe("loading");
    expect(storyGuidanceStatus({ ...known, namesKnown: false, lineCount: 2 })).toBe("loading");
  });

  it("shows an error only when nothing loaded", () => {
    expect(storyGuidanceStatus({ ...known, failed: true, lineCount: 0 })).toBe("error");
    expect(storyGuidanceStatus({ ...known, failed: true, lineCount: 2 })).toBe("ready");
  });

  it("tells empty from ready", () => {
    expect(storyGuidanceStatus({ ...known, lineCount: 0 })).toBe("empty");
    expect(storyGuidanceStatus({ ...known, lineCount: 3 })).toBe("ready");
  });
});
