/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TranscriptEntry } from "@/lib/agents/transcriptEntries";
import type { TurnSegment } from "@/lib/agents/types";
import type { TurnRowsView } from "./transcriptRows";
import { rowIndexOfEntry, segmentShown, transcriptRows, transcriptRowType } from "./transcriptRows";

interface TestEvent {
  id: string;
  userMessage?: { id: string } | null;
}

const segment = (kind: TurnSegment["kind"], patch: Partial<TurnSegment> = {}): TurnSegment => ({
  key: `${kind}-${patch.anchor ?? 0}`,
  id: `${kind}-${patch.anchor ?? 0}`,
  anchor: 0,
  kind,
  complete: true,
  part: null,
  persisted: true,
  itemCount: 0,
  items: [],
  ...patch,
});

const text = (value: string, anchor: number) =>
  segment("text", { anchor, key: `text-${anchor}`, part: { type: "text", text: value } });

const chain = (anchor: number, itemCount: number) =>
  segment("chain", { anchor, key: `chain-${anchor}`, itemCount });

const view = (messageId: string, segments: readonly TurnSegment[]): TurnRowsView => ({
  messageId,
  segments,
  visible: true,
  working: false,
  showEnd: true,
});

const userEvent = (id: string): TranscriptEntry<TestEvent> => ({
  kind: "event",
  key: id,
  event: { id, userMessage: { id: `${id}-message` } },
});

const turnEntry = (messageId: string): TranscriptEntry<TestEvent> => ({
  kind: "turn",
  key: messageId,
  messageId,
  head: undefined,
  segments: [],
  eventIds: [`${messageId}-event`],
});

const views: Record<string, TurnRowsView> = {
  "reply-1": view("reply-1", [chain(0, 3), text("Hello", 1), text("   ", 2)]),
  "reply-2": { ...view("reply-2", []), visible: false },
};

const build = (entries: readonly TranscriptEntry<TestEvent>[], leading = false) =>
  transcriptRows({
    entries,
    viewOf: (entry) => views[entry.messageId] ?? view(entry.messageId, []),
    gapAfterEventId: undefined,
    leading,
  });

describe("transcriptRows", () => {
  it("splits a turn into a row per shown segment plus its footer", () => {
    const rows = build([userEvent("ask-1"), turnEntry("reply-1")]);

    expect(rows.map(({ key }) => key)).toEqual([
      "ask-1",
      "reply-1/chain-0",
      "reply-1/text-1",
      "reply-1/end",
    ]);
    expect(rows.map(({ spacing }) => spacing)).toEqual(["none", "entry", "inner", "none"]);
    expect(rows.map((row) => transcriptRowType(row))).toEqual(["user", "chain", "text", "turnEnd"]);
  });

  it("leaves out turns with nothing to show", () => {
    expect(build([turnEntry("reply-2")])).toEqual([]);
  });

  it("spaces the first row below leading chrome", () => {
    expect(build([userEvent("ask-1")], true)[0]?.spacing).toBe("entry");
  });

  it("marks only the first segment row as the turn's lead", () => {
    const leads = build([turnEntry("reply-1")]).flatMap((row) =>
      row.kind === "segment" ? [row.leads] : [],
    );

    expect(leads).toEqual([true, false]);
  });

  it("adds a gap row after the event the newer page stops at", () => {
    const rows = transcriptRows({
      entries: [turnEntry("reply-1"), userEvent("ask-2")],
      viewOf: (entry) => views[entry.messageId] ?? view(entry.messageId, []),
      gapAfterEventId: "reply-1-event",
      leading: false,
    });

    expect(rows.map(({ key }) => key)).toContain("reply-1/gap");
    expect(rows.at(-2)?.kind).toBe("gap");
  });

  it("finds the first row of a target entry", () => {
    const rows = build([userEvent("ask-1"), turnEntry("reply-1")]);

    expect(rowIndexOfEntry(rows, "reply-1")).toBe(1);
    expect(rowIndexOfEntry(rows, undefined)).toBe(-1);
  });
});

describe("segmentShown", () => {
  it("shows a dormant chain only while its turn works", () => {
    const dormant = segment("chain", { complete: false });

    expect(segmentShown(dormant, false)).toBe(false);
    expect(segmentShown(dormant, true)).toBe(true);
    expect(segmentShown(chain(0, 2), false)).toBe(true);
  });

  it("hides blank text and empty progress updates", () => {
    expect(segmentShown(text("  ", 0), false)).toBe(false);
    expect(
      segmentShown(
        segment("update", {
          part: {
            type: "tool-ReportProgress",
            toolCallId: "call-1",
            state: "input-available",
            input: { update: " " },
          },
        }),
        false,
      ),
    ).toBe(false);
  });
});
