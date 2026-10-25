import CheckCheck from "@lucide/svelte/icons/check-check";
import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
import { describe, expect, it, vi } from "vitest";
import { ECHO_FIXTURES, ECHO_LIST } from "$lib/components/calls/echo/echoFixtures";
import {
  commitmentText,
  contextCounts,
  contextFingerprint,
  dueLabel,
  echoesBesideItems,
  hasBackground,
  hasContent,
  keepLastRelated,
  nextStepDueLabel,
  nextStepHref,
  orderOpenCommitments,
  relatedGlyph,
  relatedHeading,
  relatedKindLabel,
} from "./callContextModel";
import {
  EMPTY_CONTEXT,
  STORY_CONTEXT,
  STORY_CONTEXT_BACKGROUND_ONLY,
  STORY_CONTEXT_RELATED_ONLY,
  STORY_ITEMS,
} from "./contextFixtures";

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
    expect(hasContent(STORY_CONTEXT_RELATED_ONLY)).toBe(true);
  });

  it("keeps the background apart from what is related", () => {
    expect(hasBackground(STORY_CONTEXT_RELATED_ONLY)).toBe(false);
    expect(hasBackground({ ...EMPTY_CONTEXT, topics: ["pricing"] })).toBe(false);
    expect(hasBackground(STORY_CONTEXT_BACKGROUND_ONLY)).toBe(true);
    expect(contextFingerprint(STORY_CONTEXT_RELATED_ONLY)).toBe("");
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

describe("keepLastRelated", () => {
  const moved = { ...STORY_CONTEXT_BACKGROUND_ONLY, topics: ["churn by plan"] };

  it("keeps the last related threads while the new topics find nothing", () => {
    expect(keepLastRelated(STORY_CONTEXT_RELATED_ONLY, moved)).toEqual({
      ...moved,
      topics: STORY_CONTEXT_RELATED_ONLY.topics,
      related: STORY_CONTEXT_RELATED_ONLY.related,
    });
  });

  it("takes fresh related threads and everything else from the new answer", () => {
    const fresh = { ...STORY_CONTEXT_RELATED_ONLY, topics: ["pricing tiers"] };

    expect(keepLastRelated(STORY_CONTEXT, fresh)).toBe(fresh);
    expect(keepLastRelated(undefined, moved)).toBe(moved);
    expect(keepLastRelated(EMPTY_CONTEXT, moved)).toBe(moved);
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

describe("related", () => {
  it("carries the room's first topic in the heading when there is one", () => {
    expect(relatedHeading(["R&D grant sign-off", "calls launch"])).toBe(
      "Related · R&D grant sign-off",
    );
    expect(relatedHeading([])).toBe("Related");
  });

  it("uses the Settled glyph for memory and names each kind for screen readers", () => {
    expect(relatedGlyph("decision")).toBe(CheckCheck);
    expect(relatedGlyph("reply")).toBe(MessageCircleReply);
    expect(relatedKindLabel("decision", "meeting")).toBe("Settled");
    expect(relatedKindLabel("commitment", "meeting")).toBe("Promised");
    expect(relatedKindLabel("call", "meeting")).toBe("Earlier meeting");
    expect(relatedKindLabel("call", "call")).toBe("Earlier call");
  });
});

describe("echoesBesideItems", () => {
  it("drops an echo that shares its id with a This call item, dismissed or not", () => {
    const askEcho = { ...ECHO_FIXTURES.request, id: STORY_ITEMS.ask.id };
    const dismissedEcho = { ...ECHO_FIXTURES.request, id: STORY_ITEMS.dismissed.id };

    expect(
      echoesBesideItems(
        [askEcho, dismissedEcho, ...ECHO_LIST],
        [STORY_ITEMS.ask, STORY_ITEMS.dismissed],
      ),
    ).toEqual(ECHO_LIST);
    expect(echoesBesideItems(ECHO_LIST, [])).toEqual(ECHO_LIST);
  });
});
