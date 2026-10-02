import type { TranscriptChainSummary, TranscriptPart } from "./types.ts";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
  HARNESS_PENDING_MULTI_SELECT_PART,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { deterministicUlid } from "#ulid";
import { foldAssistantTranscript } from "./fold.ts";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
} from "./keys.ts";
import { pendingTurnRows, transcriptRows } from "./rows.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const CONVERSATION_ID = "cmdofvr28000rslkayemretc1";

const MESSAGE_ID = "cmdofvr28000rslkayemretc8";

const PARENT_ID = "cmdofvr28000rslkayemretc9";

const PARENT_EVENT = {
  id: PARENT_ID,
  sortPath: deterministicUlid(Date.UTC(2026, 0, 1), PARENT_ID),
};

const rowsOf = (messageParts: readonly TranscriptPart[], metadata?: unknown) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts, metadata },
    settled: true,
  });

const liveRowsOf = (messageParts: readonly TranscriptPart[], metadata?: unknown) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts, metadata },
    settled: false,
  });

const segmentId = (anchor: number) =>
  transcriptChildId({ parentId: PARENT_ID, messageId: MESSAGE_ID, anchor });

const eventFor = (anchor: number) => ({
  id: segmentId(anchor),
  conversationId: CONVERSATION_ID,
  parentId: PARENT_ID,
  sortPath: transcriptChildSortPath({
    parentSortPath: PARENT_EVENT.sortPath,
    messageId: MESSAGE_ID,
    anchor,
  }),
  assistantSegmentId: segmentId(anchor),
});

const PLAIN_ANSWER = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "text", state: "done", text: "Straight to the answer." },
);

const STEP_SPANS = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { type: "step-start", startedAt: 4000 },
  {
    type: "tool-SearchConnectorTools",
    state: "input-streaming",
    toolCallId: "search-1",
  },
  { type: "text", state: "done", text: "Found it." },
  { type: "step-start", startedAt: 7000 },
  { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
);

const UNFILED_HIDDEN_TOOL = parts(
  { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
  { type: "text", state: "done", text: "Checked." },
  { type: "step-start", startedAt: 4000 },
  { type: "reasoning", state: "done", text: "**Next**" },
);

const DANGLING_STEP = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "text", state: "done", text: "Checked the build." },
  { type: "step-start", startedAt: 4000 },
  { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
);

const REPEATED_CHANGE = {
  path: "src/index.ts",
  status: "modified",
  patch: "diff --git a/src/index.ts b/src/index.ts\n-old\n+new",
  binary: false,
  additions: 1,
  deletions: 1,
  beforeHash: "before",
  afterHash: "after",
};

const CUMULATIVE_DIFFS = parts(
  { type: "step-start", startedAt: 1000 },
  {
    type: "tool-EditFile",
    state: "output-available",
    toolCallId: "edit-1",
    output: { summary: "Edited files", changes: [REPEATED_CHANGE] },
  },
  {
    type: "tool-EditFile",
    state: "output-available",
    toolCallId: "edit-2",
    output: { summary: "Edited files", changes: [REPEATED_CHANGE] },
  },
);

const metadataOf = (message: unknown) => (message as { metadata?: unknown }).metadata;

const mergedFacts = (summaries: readonly TranscriptChainSummary[]) => {
  const calls = Array.flatMap(summaries, ({ toolCalls }) => toolCalls);
  const subagentCount = Array.reduce(
    summaries,
    0,
    (total, chain) => total + (chain.subagentCount ?? 0),
  );
  const webSearchCount = Array.reduce(
    summaries,
    0,
    (total, chain) => total + (chain.webSearchCount ?? 0),
  );

  return {
    toolCalls: Array.map(Array.dedupe(Array.map(calls, ({ slug }) => slug)), (slug) => ({
      slug,
      count: Array.reduce(calls, 0, (total, call) =>
        call.slug === slug ? total + call.count : total,
      ),
    })),
    connectedSlugs: Array.dedupe(Array.flatMap(summaries, ({ connectedSlugs }) => connectedSlugs)),
    questionCount: Array.reduce(summaries, 0, (total, { questionCount }) => total + questionCount),
    ...(subagentCount > 0 ? { subagentCount } : {}),
    ...(webSearchCount > 0 ? { webSearchCount } : {}),
  };
};

const FIXTURE_CASES = [
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({
    name,
    parts: parts(...message.parts),
    metadata: metadataOf(message),
  })),
  { name: "pendingChoice", parts: parts(...pendingChoiceMessage().parts), metadata: undefined },
  { name: "pendingConnect", parts: parts(...pendingConnectMessage().parts), metadata: undefined },
  { name: "empty", parts: parts(), metadata: undefined },
  { name: "harness.claudeTurn", parts: parts(...HARNESS_CLAUDE_TURN_PARTS), metadata: undefined },
  { name: "harness.codexTurn", parts: parts(...HARNESS_CODEX_TURN_PARTS), metadata: undefined },
  {
    name: "harness.claudeActivity",
    parts: parts(...HARNESS_CLAUDE_ACTIVITY_PARTS),
    metadata: undefined,
  },
  {
    name: "harness.pendingMultiSelect",
    parts: parts({ type: "step-start" }, HARNESS_PENDING_MULTI_SELECT_PART),
    metadata: undefined,
  },
];

describe("transcriptRows", () => {
  it("builds the segment, child event, item and detail rows of a reply", () => {
    expect(rowsOf(PLAIN_ANSWER)).toStrictEqual({
      segments: [
        {
          id: segmentId(0),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          anchor: 0,
          kind: "chain",
          complete: true,
          firstStepIndex: 0,
          lastStepIndex: 0,
          part: null,
          summary: {
            complete: true,
            startedAt: 1000,
            firstStepIndex: 0,
            lastStepIndex: 0,
            chainOrdinal: 0,
            itemCount: 0,
            toolCalls: [],
            connectedSlugs: [],
            questionCount: 0,
          },
        },
        {
          id: segmentId(1),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          anchor: 1,
          kind: "text",
          complete: true,
          firstStepIndex: 0,
          lastStepIndex: 0,
          part: PLAIN_ANSWER[1],
          summary: null,
        },
        {
          id: segmentId(TRANSCRIPT_FOOTER_ANCHOR),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          anchor: TRANSCRIPT_FOOTER_ANCHOR,
          kind: "footer",
          complete: true,
          firstStepIndex: 0,
          lastStepIndex: 0,
          part: null,
          summary: null,
        },
      ],
      events: [eventFor(0), eventFor(1), eventFor(TRANSCRIPT_FOOTER_ANCHOR)],
      items: [
        {
          id: transcriptItemId(MESSAGE_ID, 0),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          segmentId: segmentId(0),
          partIndex: 0,
          stepIndex: 0,
          type: "step-start",
          toolCallId: null,
          hidden: true,
          preview: { type: "step-start", hidden: true, hasDetail: true },
        },
      ],
      details: [
        {
          itemId: transcriptItemId(MESSAGE_ID, 0),
          conversationId: CONVERSATION_ID,
          part: PLAIN_ANSWER[0],
        },
      ],
      message: {
        persistedSteps: 1,
        persistedParts: 2,
        transcriptSummary: {
          partCount: 2,
          stepCount: 1,
          lastSegment: {
            anchor: 1,
            kind: "text",
            complete: true,
            firstStepIndex: 0,
            lastStepIndex: 0,
            summary: null,
          },
          chainCount: 1,
          facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
          lastText: "Straight to the answer.",
          pendingClientTools: [],
          outcome: null,
          latestProgress: null,
          latestActivity: null,
          citations: [],
          inlineAttachmentIds: [],
          fileChangeFingerprints: [],
        },
        schemaVersion: 2,
      },
    });
  });

  it("numbers chains among chain segments and stores closers with their original part", () => {
    const rows = rowsOf(STEP_SPANS);

    expect(rows.segments.map(({ kind, anchor }) => `${kind}:${anchor}`)).toStrictEqual([
      "chain:0",
      "text:4",
      "chain:5",
      `footer:${TRANSCRIPT_FOOTER_ANCHOR}`,
    ]);
    expect(rows.segments.map(({ summary }) => summary?.chainOrdinal ?? null)).toStrictEqual([
      0,
      null,
      1,
      null,
    ]);
    expect(rows.segments[1]?.part).toBe(STEP_SPANS[4]);
    expect(rows.segments.at(-1)).toMatchObject({ firstStepIndex: 2, lastStepIndex: 2 });
  });

  it("times chains from the message timing and treats a malformed timing as absent", () => {
    const timing = {
      startedAt: 1000,
      finishedAt: 9000,
      steps: [
        { startedAt: 1000, finishedAt: 3000 },
        { startedAt: 4000, finishedAt: 7000 },
        { startedAt: 7000 },
      ],
    };
    const untimed = rowsOf(STEP_SPANS);

    expect(rowsOf(STEP_SPANS, { timing }).segments[0]?.summary).toMatchObject({
      startedAt: 1000,
      finishedAt: 7000,
      durationMs: 5000,
    });
    expect(untimed.segments[0]?.summary).not.toHaveProperty("durationMs");
    expect(rowsOf(STEP_SPANS, { timing: { startedAt: "soon" } })).toStrictEqual(untimed);
    expect(rowsOf(STEP_SPANS, "not metadata")).toStrictEqual(untimed);
  });

  it("files items under their chain and leaves a hidden item outside any chain unfiled", () => {
    const rows = rowsOf(UNFILED_HIDDEN_TOOL);

    expect(
      rows.items.map(({ partIndex, hidden, segmentId: filed }) => [partIndex, hidden, filed]),
    ).toStrictEqual([
      [0, true, null],
      [2, true, segmentId(2)],
      [3, false, segmentId(2)],
    ]);
  });

  it("records the tool call id of tool parts only", () => {
    expect(
      rowsOf(STEP_SPANS).items.map(({ partIndex, toolCallId }) => [partIndex, toolCallId]),
    ).toStrictEqual([
      [0, null],
      [1, null],
      [2, null],
      [3, "search-1"],
      [5, null],
      [6, "wb-1"],
    ]);
  });

  it("keeps the original part in the detail while the preview reflects the deduped part", () => {
    const rows = rowsOf(CUMULATIVE_DIFFS);

    expect(rows.details.map(({ part }) => part)).toStrictEqual(CUMULATIVE_DIFFS);
    expect(rows.details[2]?.part).toBe(CUMULATIVE_DIFFS[2]);
    expect(rows.items[2]).toMatchObject({
      type: "tool-EditFile",
      toolCallId: "edit-2",
      hidden: true,
      preview: { type: "tool-EditFile", hidden: true, hasDetail: true },
    });
  });

  it.each(FIXTURE_CASES)("always ends the $name outline with the footer", (fixture) => {
    const rows = rowsOf(fixture.parts, fixture.metadata);
    const lastStepIndex = Math.max(0, foldAssistantTranscript(fixture.parts).stepCount - 1);

    expect(rows.segments.at(-1)).toStrictEqual({
      id: segmentId(TRANSCRIPT_FOOTER_ANCHOR),
      conversationId: CONVERSATION_ID,
      assistantMessageId: MESSAGE_ID,
      anchor: TRANSCRIPT_FOOTER_ANCHOR,
      kind: "footer",
      complete: true,
      firstStepIndex: lastStepIndex,
      lastStepIndex,
      part: null,
      summary: null,
    });
    expect(rows.events).toStrictEqual(rows.segments.map(({ anchor }) => eventFor(anchor)));
    expect(rows.details.map(({ itemId }) => itemId)).toStrictEqual(rows.items.map(({ id }) => id));
  });

  it.each(FIXTURE_CASES)("stores $name's chain summaries and closer parts apart", (fixture) => {
    const { segments } = rowsOf(fixture.parts, fixture.metadata);
    const chains = segments.filter(({ kind }) => kind === "chain");
    const closers = segments.filter(({ kind }) => kind !== "chain" && kind !== "footer");

    expect(chains.every(({ part, summary }) => part === null && summary !== null)).toBe(true);
    expect(closers.every(({ part, summary }) => part !== null && summary === null)).toBe(true);
  });

  it.each(FIXTURE_CASES)("summarizes $name's last outline row and chain count", (fixture) => {
    const { segments, message } = rowsOf(fixture.parts, fixture.metadata);
    const outline = segments.filter(({ kind }) => kind !== "footer");
    const last = outline.at(-1);
    const { lastSegment, chainCount } = message.transcriptSummary;

    expect(chainCount).toBe(outline.filter(({ kind }) => kind === "chain").length);
    expect(lastSegment === null).toBe(last === undefined);
    expect(lastSegment?.anchor).toBe(last?.anchor);
    expect(lastSegment?.kind).toBe(last?.kind);
    expect(lastSegment?.complete).toBe(last?.complete);
    expect(lastSegment?.firstStepIndex).toBe(last?.firstStepIndex);
    expect(lastSegment?.lastStepIndex).toBe(last?.lastStepIndex);
    expect(lastSegment?.summary?.chainOrdinal).toBe(last?.summary?.chainOrdinal);
  });

  it.each(FIXTURE_CASES)("merges $name's chain facts into the message facts", (fixture) => {
    const { segments, message } = rowsOf(fixture.parts, fixture.metadata);
    const summaries = Array.filterMap(segments, ({ summary }) => Option.fromNullable(summary));

    expect(message.transcriptSummary.facts).toStrictEqual(mergedFacts(summaries));
  });

  it("stores a harness chain's subagent count and latest step on the rows", () => {
    const { segments, message } = rowsOf(parts(...HARNESS_CLAUDE_ACTIVITY_PARTS));

    expect(segments.map(({ kind }) => kind)).toStrictEqual(["chain", "footer"]);
    expect(segments[0]?.summary).toMatchObject({ itemCount: 2, subagentCount: 1 });
    expect(segments[0]?.summary).not.toHaveProperty("webSearchCount");
    expect(message.transcriptSummary).toMatchObject({
      facts: { subagentCount: 1 },
      latestActivity: { partIndex: 2, preview: { type: "tool-Agent" } },
    });
  });

  it("drops a trailing chain that shows nothing only once the turn is settled", () => {
    const live = liveRowsOf(DANGLING_STEP);
    const settled = rowsOf(DANGLING_STEP);

    expect(live.segments.map(({ kind, anchor }) => `${kind}:${anchor}`)).toStrictEqual([
      "chain:0",
      "text:1",
      "chain:2",
      `footer:${TRANSCRIPT_FOOTER_ANCHOR}`,
    ]);
    expect(settled.segments.map(({ kind, anchor }) => `${kind}:${anchor}`)).toStrictEqual([
      "chain:0",
      "text:1",
      `footer:${TRANSCRIPT_FOOTER_ANCHOR}`,
    ]);
    expect(settled.events).toStrictEqual(settled.segments.map(({ anchor }) => eventFor(anchor)));
    expect(
      settled.items.map(({ partIndex, hidden, segmentId: filed }) => [partIndex, hidden, filed]),
    ).toStrictEqual([
      [0, true, segmentId(0)],
      [2, true, null],
      [3, true, null],
    ]);
    expect(settled.details).toStrictEqual(live.details);
    expect(settled.message).toMatchObject({
      persistedSteps: 2,
      persistedParts: 4,
      transcriptSummary: {
        chainCount: 1,
        lastSegment: {
          anchor: 1,
          kind: "text",
          complete: true,
          firstStepIndex: 0,
          lastStepIndex: 0,
          summary: null,
        },
      },
    });
    expect(live.message.transcriptSummary.chainCount).toBe(2);
  });

  it("settles a lone step marker down to the footer", () => {
    const settled = rowsOf(parts({ type: "step-start", startedAt: 1000 }));

    expect(settled.segments.map(({ kind }) => kind)).toStrictEqual(["footer"]);
    expect(settled.items.map(({ segmentId: filed }) => filed)).toStrictEqual([null]);
    expect(settled.message.transcriptSummary).toMatchObject({ chainCount: 0, lastSegment: null });
  });

  it.each([
    { name: "plainAnswer", parts: PLAIN_ANSWER },
    { name: "stepSpans", parts: STEP_SPANS },
    { name: "unfiledHiddenTool", parts: UNFILED_HIDDEN_TOOL },
  ])("keeps $name's chains as they are when settled", ({ parts: messageParts }) => {
    expect(rowsOf(messageParts)).toStrictEqual(liveRowsOf(messageParts));
  });

  it.each([...FIXTURE_CASES, { name: "danglingStep", parts: DANGLING_STEP, metadata: undefined }])(
    "settles $name by dropping only a trailing chain that shows nothing",
    (fixture) => {
      const live = liveRowsOf(fixture.parts, fixture.metadata);
      const settled = rowsOf(fixture.parts, fixture.metadata);
      const trailing = live.segments.filter(({ kind }) => kind !== "footer").at(-1);
      const danglingId =
        trailing?.kind === "chain" &&
        !live.items.some(({ hidden, segmentId: filed }) => !hidden && filed === trailing.id)
          ? trailing.id
          : undefined;

      expect(settled.segments).toStrictEqual(live.segments.filter(({ id }) => id !== danglingId));
      expect(settled.events).toStrictEqual(live.events.filter(({ id }) => id !== danglingId));
      expect(settled.items).toStrictEqual(
        live.items.map((row) => (row.segmentId === danglingId ? { ...row, segmentId: null } : row)),
      );
      expect(settled.details).toStrictEqual(live.details);
      expect(settled.message.transcriptSummary.chainCount).toBe(
        live.message.transcriptSummary.chainCount - (danglingId === undefined ? 0 : 1),
      );
    },
  );
});

describe("pendingTurnRows", () => {
  const pending = (startedAt?: number) =>
    pendingTurnRows({
      conversationId: CONVERSATION_ID,
      parentEvent: PARENT_EVENT,
      messageId: MESSAGE_ID,
      startedAt,
    });

  it("opens an empty working chain and the footer before any part exists", () => {
    expect(pending(1000)).toStrictEqual({
      segments: [
        {
          id: segmentId(0),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          anchor: 0,
          kind: "chain",
          complete: false,
          firstStepIndex: 0,
          lastStepIndex: 0,
          part: null,
          summary: {
            complete: false,
            startedAt: 1000,
            firstStepIndex: 0,
            lastStepIndex: 0,
            chainOrdinal: 0,
            itemCount: 0,
            toolCalls: [],
            connectedSlugs: [],
            questionCount: 0,
          },
        },
        {
          id: segmentId(TRANSCRIPT_FOOTER_ANCHOR),
          conversationId: CONVERSATION_ID,
          assistantMessageId: MESSAGE_ID,
          anchor: TRANSCRIPT_FOOTER_ANCHOR,
          kind: "footer",
          complete: true,
          firstStepIndex: 0,
          lastStepIndex: 0,
          part: null,
          summary: null,
        },
      ],
      events: [eventFor(0), eventFor(TRANSCRIPT_FOOTER_ANCHOR)],
      items: [],
      details: [],
      message: {
        persistedSteps: 0,
        persistedParts: 0,
        transcriptSummary: {
          partCount: 0,
          stepCount: 0,
          lastSegment: {
            anchor: 0,
            kind: "chain",
            complete: false,
            firstStepIndex: 0,
            lastStepIndex: 0,
            summary: { startedAt: 1000, chainOrdinal: 0 },
          },
          chainCount: 1,
          facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
          lastText: null,
          pendingClientTools: [],
          outcome: null,
          latestProgress: null,
          latestActivity: null,
          citations: [],
          inlineAttachmentIds: [],
          fileChangeFingerprints: [],
        },
        schemaVersion: 2,
      },
    });
  });

  it("leaves the start time off the chain summary when it is unknown", () => {
    expect(pending().segments[0]?.summary).not.toHaveProperty("startedAt");
    expect(pending().message.transcriptSummary.lastSegment?.summary).toStrictEqual({
      chainOrdinal: 0,
    });
  });

  it("matches the rows the first step marker folds into", () => {
    const placeholder = liveRowsOf(parts({ type: "step-start", startedAt: 1000 }), {
      timing: { startedAt: 1000, steps: [] },
    });
    const optimistic = pending(1000);

    expect(optimistic.segments.map(({ id, anchor }) => [id, anchor])).toStrictEqual(
      placeholder.segments.map(({ id, anchor }) => [id, anchor]),
    );
    expect(optimistic.segments).toStrictEqual(placeholder.segments);
    expect(optimistic.events).toStrictEqual(placeholder.events);
    expect(optimistic.message.transcriptSummary).toMatchObject({
      lastSegment: placeholder.message.transcriptSummary.lastSegment,
      chainCount: placeholder.message.transcriptSummary.chainCount,
    });
  });
});
