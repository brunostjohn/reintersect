import { describe, expect, it, vi } from "vitest";
import {
  commitmentText,
  contextCounts,
  contextFingerprint,
  dueLabel,
  hasContent,
  nextStepDueLabel,
  nextStepHref,
  orderOpenCommitments,
} from "./callContextModel";
import { EMPTY_CONTEXT, STORY_CONTEXT } from "./contextFixtures";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const RECAP = "/circles/launch/conversation/post-1/call/call-1/summary";

const commitment = (memoryId: string, dueAt: number | null) => ({
  memoryId,
  memberId: "member-1",
  name: "Ada",
  text: `Ada: ${memoryId}`,
  dueAt,
  permalink: null,
  sourceLabel: null,
  quote: null,
});

describe("orderOpenCommitments", () => {
  it("puts the soonest due first and undated ones last in their original order", () => {
    const ordered = orderOpenCommitments([
      commitment("undated-a", null),
      commitment("later", Date.UTC(2026, 9, 2)),
      commitment("undated-b", null),
      commitment("sooner", Date.UTC(2026, 8, 25)),
    ]);

    expect(ordered.map((item) => item.memoryId)).toEqual([
      "sooner",
      "later",
      "undated-a",
      "undated-b",
    ]);
  });
});

describe("contextFingerprint", () => {
  it("changes when a row joins and stays put for the same rows", () => {
    const withOneMore = {
      ...STORY_CONTEXT,
      open: [...STORY_CONTEXT.open, commitment("new", null)],
    };

    expect(contextFingerprint(STORY_CONTEXT)).toBe(contextFingerprint({ ...STORY_CONTEXT }));
    expect(contextFingerprint(withOneMore)).not.toBe(contextFingerprint(STORY_CONTEXT));
  });

  it("tells a Decision from something settled on a call", () => {
    expect(contextFingerprint(STORY_CONTEXT)).toContain("d:decision-1");
    expect(contextFingerprint(STORY_CONTEXT)).toContain("c:memory-decision-1");
    expect(contextFingerprint(EMPTY_CONTEXT)).toBe("");
  });
});

describe("hasContent", () => {
  it("is false only when every section is empty", () => {
    expect(hasContent(EMPTY_CONTEXT)).toBe(false);
    expect(hasContent(STORY_CONTEXT)).toBe(true);
    expect(hasContent({ ...EMPTY_CONTEXT, lastCall: STORY_CONTEXT.lastCall })).toBe(true);
    expect(hasContent({ ...EMPTY_CONTEXT, open: [commitment("only", null)] })).toBe(true);
  });

  it("counts each section for analytics", () => {
    expect(contextCounts(STORY_CONTEXT)).toEqual({
      settled_count: 4,
      owner_count: 2,
      open_count: 3,
      has_last_call: true,
    });
  });
});

describe("commitmentText", () => {
  it("drops the owner's name the mirror prefixed, since the row names them", () => {
    expect(commitmentText({ ...commitment("x", null), text: "Ada: send the brief" })).toBe(
      "send the brief",
    );
    expect(commitmentText({ ...commitment("x", null), text: "Priya: book the room" })).toBe(
      "Priya: book the room",
    );
  });
});

describe("nextStepHref", () => {
  it("opens the recap at the step's first cited segment", () => {
    const step = { owner: "m1", text: "Send the brief", due: null, cites: ["s12", "s14"] };

    expect(nextStepHref({ permalink: RECAP, step })).toBe(`${RECAP}?source=citation&segment=12`);
  });

  it("replaces a segment the permalink already carries", () => {
    const step = { owner: null, text: "Book the room", due: null, cites: ["s3"] };

    expect(nextStepHref({ permalink: `${RECAP}?segment=40`, step })).toBe(
      `${RECAP}?source=citation&segment=3`,
    );
  });
});

describe("dueLabel", () => {
  it("names the UTC calendar day or says there is none", () => {
    expect(dueLabel(Date.UTC(2026, 8, 26))).toBe("Due Sep 26");
    expect(dueLabel(null)).toBe("No due date");
  });

  it("reads a next step's calendar date and stays quiet without one", () => {
    expect(nextStepDueLabel({ owner: "m1", text: "x", due: "2026-10-01", cites: ["s1"] })).toBe(
      "Due Oct 1",
    );
    expect(nextStepDueLabel({ owner: "m1", text: "x", due: null, cites: ["s1"] })).toBeNull();
  });
});
