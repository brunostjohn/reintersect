import type { JSONContent } from "@tiptap/core";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { storyHistoryBlocks, storyHistoryEntries, storyHistoryLeadOf } from "./storyHistoryEntries";

const CIRCLE_GATE = "circle:team-design";

const PROVENANCE = {
  type: "provenance",
  attrs: { sources: [{ kind: "chat_message", ref: "message-1" }] },
};

const text = (value: string, marks?: JSONContent["marks"]): JSONContent =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (blockId: string | null, ...content: Array<JSONContent>): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind, blockId: `region-${kind}` },
});

const doc = (...content: Array<JSONContent>): JSONContent => ({
  type: "doc",
  content: [
    { type: STORY_NODE.title, attrs: { emoji: "📱" }, content: [text("Launch")] },
    ...content,
  ],
});

describe("storyHistoryLeadOf", () => {
  it("reads every lead the writer produces", () => {
    expect(
      Option.map(storyHistoryLeadOf("Oct 16, 2026: Shipped."), ({ period }) => period),
    ).toEqual(Option.some({ level: "day", year: 2026, month: 10, day: 16, lastYear: 2026 }));
    expect(
      Option.map(storyHistoryLeadOf("Oct 2026: Folded."), ({ period }) => period.level),
    ).toEqual(Option.some("month"));
    expect(
      Option.map(storyHistoryLeadOf("Q3 2026: Folded."), ({ period }) => period.month),
    ).toEqual(Option.some(7));
    expect(Option.map(storyHistoryLeadOf("2025: Folded."), ({ period }) => period.level)).toEqual(
      Option.some("year"),
    );
    expect(
      Option.map(storyHistoryLeadOf("2024 to 2026: Folded."), ({ period }) => [
        period.year,
        period.lastYear,
      ]),
    ).toEqual(Option.some([2024, 2026]));
  });

  it("measures the lead so it can be cut off the text", () => {
    expect(Option.map(storyHistoryLeadOf("Oct 6, 2026: Shipped."), ({ length }) => length)).toEqual(
      Option.some("Oct 6, 2026: ".length),
    );
  });

  it("ignores text that only looks like a lead", () => {
    expect(storyHistoryLeadOf("Feb 30, 2026: Not a day.")).toEqual(Option.none());
    expect(storyHistoryLeadOf("Oct 16 2026: Missing comma.")).toEqual(Option.none());
    expect(storyHistoryLeadOf("Then on Oct 16, 2026: mid-sentence.")).toEqual(Option.none());
  });
});

describe("storyHistoryBlocks", () => {
  it("takes everything after the History marker", () => {
    const entry = paragraph("history-1", text("Oct 16, 2026: Shipped."));
    const blocks = storyHistoryBlocks(
      doc(region("now"), paragraph("now-1", text("Now.")), region("history"), entry),
    );

    expect(blocks).toEqual([entry]);
  });

  it("is empty when the story has no History region", () => {
    expect(storyHistoryBlocks(doc(paragraph("now-1", text("Now."))))).toEqual([]);
    expect(storyHistoryBlocks(undefined)).toEqual([]);
  });
});

describe("storyHistoryEntries", () => {
  it("moves the date lead into the period and keeps citations", () => {
    const [entry] = storyHistoryEntries([
      paragraph(
        "history-1",
        text("Oct 16, 2026: "),
        text("Grace shipped offline mode.", [PROVENANCE]),
      ),
    ]);

    expect(entry?.key).toBe("history-1");
    expect(entry?.period).toEqual({ level: "day", year: 2026, month: 10, day: 16, lastYear: 2026 });
    expect(entry?.paragraph.content).toEqual([text("Grace shipped offline mode.", [PROVENANCE])]);
  });

  it("cuts a lead that a person typed into the same run as the text", () => {
    const [entry] = storyHistoryEntries([
      paragraph("history-1", text("Oct 2026: Folded entries.")),
    ]);

    expect(entry?.period?.level).toBe("month");
    expect(entry?.paragraph.content).toEqual([text("Folded entries.")]);
  });

  it("keeps an entry with no lead and leaves its period empty", () => {
    const [entry] = storyHistoryEntries([paragraph(null, text("Written by hand."))]);

    expect(entry?.key).toBe("history-0");
    expect(entry?.period).toBeNull();
  });

  it("carries a private section's audience and drops gate marks from the text", () => {
    const [sectioned, marked] = storyHistoryEntries([
      {
        type: STORY_NODE.privateSection,
        attrs: { blockId: "private-1", gate: CIRCLE_GATE },
        content: [paragraph("history-1", text("Oct 2, 2026: Design reviewed the screens."))],
      },
      paragraph(
        "history-2",
        text("Oct 3, 2026: "),
        text("Pricing held.", [{ type: STORY_GATE_MARK, attrs: { gate: CIRCLE_GATE } }]),
      ),
    ]);

    expect(sectioned?.gate).toBe(CIRCLE_GATE);
    expect(marked?.gate).toBe(CIRCLE_GATE);
    expect(marked?.paragraph.content).toEqual([text("Pricing held.", [])]);
  });

  it("skips live blocks, empty entries and anything that isn't prose", () => {
    const entries = storyHistoryEntries([
      { type: STORY_NODE.live, attrs: { blockId: "live-1", kind: "people" } },
      paragraph("history-1", text("Oct 16, 2026: ")),
      { type: "heading", attrs: { level: 2 }, content: [text("Heading")] },
      paragraph("history-2", text("Oct 17, 2026: Kept.")),
    ]);

    expect(entries.map(({ key }) => key)).toEqual(["history-2"]);
  });
});
