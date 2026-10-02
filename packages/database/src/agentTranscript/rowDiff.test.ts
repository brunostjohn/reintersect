import type { TranscriptPart, TranscriptRows } from "./types.ts";
import { describe, expect, it } from "vitest";
import { agentErrorPart, multiChoicePart, stepStart, textPart } from "#agentFixtures/index";
import { deterministicUlid } from "#ulid";
import { TRANSCRIPT_FOOTER_ANCHOR, transcriptChildId, transcriptItemId } from "./keys.ts";
import { diffTranscriptRows, transcriptRowFingerprints } from "./rowDiff.ts";
import { transcriptRows } from "./rows.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const CONVERSATION_ID = "cmdofvr28000rslkayemretc1";

const MESSAGE_ID = "cmdofvr28000rslkayemretc8";

const PARENT_ID = "cmdofvr28000rslkayemretc9";

const PARENT_EVENT = {
  id: PARENT_ID,
  sortPath: deterministicUlid(Date.UTC(2026, 0, 1), PARENT_ID),
};

const FOOTER = `footer:${TRANSCRIPT_FOOTER_ANCHOR}`;

const rowsOf = (messageParts: readonly TranscriptPart[]) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts },
    settled: false,
  });

const sealedRowsOf = (messageParts: readonly TranscriptPart[]) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts },
    settled: true,
  });

const segmentId = (anchor: number) =>
  transcriptChildId({ parentId: PARENT_ID, messageId: MESSAGE_ID, anchor });

const diffOf = (previous: readonly TranscriptPart[], next: readonly TranscriptPart[]) =>
  diffTranscriptRows({
    previous: transcriptRowFingerprints(rowsOf(previous)),
    next: rowsOf(next),
  });

const outlineOf = ({
  create,
  update,
  removeSegmentIds,
  removeItemIds,
}: ReturnType<typeof diffOf>) => ({
  create: {
    segments: create.segments.map(({ kind, anchor }) => `${kind}:${anchor}`),
    events: create.events.map(({ id }) => id),
    items: create.items.map(({ partIndex }) => partIndex),
    details: create.details.map(({ itemId }) => itemId),
  },
  update: {
    segments: update.segments.map(({ kind, anchor }) => `${kind}:${anchor}`),
    items: update.items.map(({ partIndex }) => partIndex),
    details: update.details.map(({ itemId }) => itemId),
  },
  removeSegmentIds,
  removeItemIds,
});

const EMPTY_OUTLINE = {
  create: { segments: [], events: [], items: [], details: [] },
  update: { segments: [], items: [], details: [] },
  removeSegmentIds: [],
  removeItemIds: [],
};

const FIRST_STEP = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  {
    type: "tool-SearchConnectorTools",
    state: "output-available",
    toolCallId: "search-1",
    input: { queries: [{ use_case: "find a calendar" }] },
    output: {},
  },
);

const SECOND_STEP = parts(
  { type: "step-start", startedAt: 4000 },
  { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "workbench-1" },
);

const DANGLING_STEP = parts(stepStart(1000), textPart("Checked the build."), stepStart(4000), {
  type: "tool-CheckCommand",
  state: "output-available",
  toolCallId: "check",
  output: {},
});

const CONTINUATION = parts(stepStart(7000), {
  type: "reasoning",
  state: "done",
  text: "**Picking it back up**",
});

const choiceTurn = (state: "input-available" | "output-available") =>
  parts(
    stepStart(1000),
    textPart("Before I start, two quick questions."),
    multiChoicePart({ state, questionCount: 2, answers: ["reply", "skipped"], ordinal: 90 }),
    stepStart(4000),
    { type: "reasoning", state: "done", text: "**Summarising**" },
  );

const erroredTurn = (phase: "retrying" | "failed") =>
  parts(
    stepStart(1000),
    textPart("Working on it."),
    agentErrorPart({ kind: "provider-overloaded", phase }),
  );

describe("transcriptRowFingerprints", () => {
  it("keys every row by its table and fingerprints it with its canonical JSON", () => {
    const rows = rowsOf([...FIRST_STEP, textPart("Found one.")]);
    const fingerprints = transcriptRowFingerprints(rows);
    const [chain] = rows.segments;
    const chainFingerprint = fingerprints.get(`segment:${segmentId(0)}`) ?? "";

    expect([...fingerprints.keys()]).toStrictEqual([
      `segment:${segmentId(0)}`,
      `segment:${segmentId(3)}`,
      `segment:${segmentId(TRANSCRIPT_FOOTER_ANCHOR)}`,
      `event:${segmentId(0)}`,
      `event:${segmentId(3)}`,
      `event:${segmentId(TRANSCRIPT_FOOTER_ANCHOR)}`,
      ...[0, 1, 2].map((partIndex) => `item:${transcriptItemId(MESSAGE_ID, partIndex)}`),
      ...[0, 1, 2].map((partIndex) => `detail:${transcriptItemId(MESSAGE_ID, partIndex)}`),
    ]);
    expect(JSON.parse(chainFingerprint)).toStrictEqual(JSON.parse(JSON.stringify(chain)));
    expect(Object.keys(JSON.parse(chainFingerprint))).toStrictEqual(Object.keys(chain).sort());
    expect(
      transcriptRowFingerprints(rowsOf([...FIRST_STEP, textPart("Found one.")])),
    ).toStrictEqual(fingerprints);
  });

  it("ignores key order at every depth", () => {
    const reverseKeys = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(reverseKeys);
      if (value === null || typeof value !== "object") return value;

      return Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([key, nested]) => [key, reverseKeys(nested)]),
      );
    };
    const rows = rowsOf([...FIRST_STEP, ...SECOND_STEP]);

    expect(transcriptRowFingerprints(reverseKeys(rows) as TranscriptRows)).toStrictEqual(
      transcriptRowFingerprints(rows),
    );
  });
});

describe("diffTranscriptRows", () => {
  it("creates every row, with an event beside each segment, on the first write", () => {
    const next = rowsOf(FIRST_STEP);
    const diff = diffTranscriptRows({ previous: undefined, next });

    expect(diff.create).toStrictEqual({
      segments: next.segments,
      events: next.events,
      items: next.items,
      details: next.details,
    });
    expect(diff.create.events.map(({ id }) => id)).toStrictEqual(
      diff.create.segments.map(({ id }) => id),
    );
    expect(diff.update).toStrictEqual({ segments: [], items: [], details: [] });
    expect(diff.fingerprints).toStrictEqual(transcriptRowFingerprints(next));
  });

  it("returns an empty diff for an unchanged re-fold", () => {
    const messageParts = [...FIRST_STEP, textPart("Found one."), ...SECOND_STEP];

    expect(outlineOf(diffOf(messageParts, messageParts))).toStrictEqual(EMPTY_OUTLINE);
  });

  it("creates only the new rows when a step is appended and updates the open chain", () => {
    const diff = diffOf(FIRST_STEP, [...FIRST_STEP, ...SECOND_STEP]);

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      create: {
        segments: [],
        events: [],
        items: [3, 4],
        details: [3, 4].map((partIndex) => transcriptItemId(MESSAGE_ID, partIndex)),
      },
      update: { segments: ["chain:0", FOOTER], items: [], details: [] },
    });
    expect(diff.update.segments[0]?.summary).toMatchObject({ lastStepIndex: 1, itemCount: 3 });
  });

  it("creates a closer together with its child event and completes the chain it closes", () => {
    const diff = diffOf(FIRST_STEP, [...FIRST_STEP, textPart("Found one.")]);

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      create: { segments: ["text:3"], events: [segmentId(3)], items: [], details: [] },
      update: { segments: ["chain:0"], items: [], details: [] },
    });
    expect(diff.update.segments[0]).toMatchObject({ complete: true, summary: { complete: true } });
  });

  it("updates only the item, its detail and the chain summary for a client tool output", () => {
    const diff = diffOf(choiceTurn("input-available"), choiceTurn("output-available"));

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      update: {
        segments: ["chain:2"],
        items: [2],
        details: [transcriptItemId(MESSAGE_ID, 2)],
      },
    });
    expect(diff.update.segments[0]?.summary).toMatchObject({ questionCount: 2 });
  });

  it("updates only the error segment when the error part is rewritten in place", () => {
    const diff = diffOf(erroredTurn("retrying"), erroredTurn("failed"));

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      update: { segments: ["error:2"], items: [], details: [] },
    });
  });

  it("removes segments and items a shorter re-fold no longer has, never the footer", () => {
    const diff = diffOf(
      [...FIRST_STEP, textPart("Found one."), ...SECOND_STEP],
      FIRST_STEP.slice(0, 2),
    );

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      update: { segments: ["chain:0", FOOTER], items: [], details: [] },
      removeSegmentIds: [segmentId(3), segmentId(4)],
      removeItemIds: [2, 4, 5].map((partIndex) => transcriptItemId(MESSAGE_ID, partIndex)),
    });
    expect(diff.removeSegmentIds).not.toContain(segmentId(TRANSCRIPT_FOOTER_ANCHOR));
  });

  it("removes the dangling chain and unfiles its items when the turn is sealed", () => {
    const diff = diffTranscriptRows({
      previous: transcriptRowFingerprints(rowsOf(DANGLING_STEP)),
      next: sealedRowsOf(DANGLING_STEP),
    });

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      update: { segments: [], items: [2, 3], details: [] },
      removeSegmentIds: [segmentId(2)],
    });
    expect(diff.update.items.map(({ segmentId: filed }) => filed)).toStrictEqual([null, null]);
  });

  it("re-creates the dropped chain and its event at the same anchor when the turn continues", () => {
    const diff = diffTranscriptRows({
      previous: transcriptRowFingerprints(sealedRowsOf(DANGLING_STEP)),
      next: rowsOf([...DANGLING_STEP, ...CONTINUATION]),
    });

    expect(outlineOf(diff)).toStrictEqual({
      ...EMPTY_OUTLINE,
      create: {
        segments: ["chain:2"],
        events: [segmentId(2)],
        items: [4, 5],
        details: [4, 5].map((partIndex) => transcriptItemId(MESSAGE_ID, partIndex)),
      },
      update: { segments: [FOOTER], items: [2, 3], details: [] },
    });
    expect(diff.update.items.map(({ segmentId: filed }) => filed)).toStrictEqual([
      segmentId(2),
      segmentId(2),
    ]);
  });

  it("carries the next fingerprints forward so the following diff starts from them", () => {
    const first = diffTranscriptRows({ previous: undefined, next: rowsOf(FIRST_STEP) });
    const second = diffTranscriptRows({
      previous: first.fingerprints,
      next: rowsOf([...FIRST_STEP, ...SECOND_STEP]),
    });

    expect(outlineOf(second)).toStrictEqual(
      outlineOf(diffOf(FIRST_STEP, [...FIRST_STEP, ...SECOND_STEP])),
    );
  });
});
