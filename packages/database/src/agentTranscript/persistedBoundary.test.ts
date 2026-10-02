import type { TranscriptPart } from "./types.ts";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { foldAssistantTranscript, foldStep } from "./fold.ts";
import { boundaryFromPersisted } from "./persistedBoundary.ts";
import { pendingTurnRows, transcriptRows } from "./rows.ts";
import { summarizeTranscript } from "./transcriptSummary.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const fileChange = (path: string) => ({
  path,
  status: "modified",
  patch: `diff --git a/${path} b/${path}\n@@ -1 +1 @@\n-old\n+new`,
  binary: false,
  additions: 1,
  deletions: 1,
  beforeHash: "before",
  afterHash: `after-${path}`,
});

const editFile = (toolCallId: string, paths: string[]) => ({
  type: "tool-EditFile",
  state: "output-available",
  toolCallId,
  input: { path: paths.at(-1) },
  output: { summary: "Edited files", changes: paths.map(fileChange) },
});

const GOLDEN = {
  stepSpans: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
    { type: "text", state: "done", text: "Found it." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
  ),
  laterStepTimestamp: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start", startedAt: 4000 },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  ),
  textThenNextStep: parts(
    { type: "tool-SearchConnectorTools", state: "output-available", toolCallId: "search-1" },
    { type: "text", state: "done", text: "I found one." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "workbench-1" },
  ),
  hiddenToolsAfterText: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checking the build." },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
    { type: "tool-ReadCommandOutput", state: "output-available", toolCallId: "read", output: {} },
    { type: "step-start", startedAt: 4000 },
    {
      type: "tool-ReadFile",
      state: "input-available",
      toolCallId: "file",
      input: { path: "src/index.ts" },
    },
  ),
  secondReplyGrowing: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "step-start", startedAt: 4000 },
    { type: "reasoning", state: "done", text: "**Checking**" },
    { type: "text", state: "streaming", text: "Done" },
  ),
  danglingStep: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checked the build." },
    { type: "step-start", startedAt: 4000 },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
    { type: "step-start", startedAt: 7000 },
    { type: "reasoning", state: "done", text: "**Picking it back up**" },
    { type: "text", state: "done", text: "Done." },
  ),
  errorBetweenSteps: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    {
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "provider-overloaded", phase: "recovered", retryable: true },
    },
    { type: "step-start", startedAt: 4000 },
    { type: "text", state: "done", text: "Back on track." },
  ),
  repeatedFileChanges: parts(
    { type: "step-start", startedAt: 1000 },
    editFile("edit-1", ["src/index.ts"]),
    { type: "step-start", startedAt: 4000 },
    editFile("edit-2", ["src/index.ts", "src/other.ts"]),
    { type: "step-start", startedAt: 7000 },
    editFile("edit-3", ["src/index.ts", "src/other.ts"]),
    { type: "text", state: "done", text: "Edited both files." },
  ),
};

const CASES = [
  ...Object.entries(GOLDEN).map(([name, messageParts]) => ({ name, parts: messageParts })),
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({ name, parts: parts(...message.parts) })),
  { name: "pendingChoice", parts: parts(...pendingChoiceMessage().parts) },
  { name: "pendingConnect", parts: parts(...pendingConnectMessage().parts) },
];

const stepBoundaries = (messageParts: readonly TranscriptPart[]) =>
  Array.dedupe([
    0,
    ...Array.filterMap(messageParts, ({ type }, index) =>
      type === "step-start" ? Option.some(index) : Option.none(),
    ),
    messageParts.length,
  ]);

interface RowsAtOptions {
  messageParts: readonly TranscriptPart[];
  settled: boolean;
}

const rowsAt = ({ messageParts, settled }: RowsAtOptions) =>
  transcriptRows({
    conversationId: "conversation",
    parentEvent: { id: "turnevent", sortPath: "0001" },
    message: { id: "m1", parts: messageParts },
    settled,
  });

const persistedAt = (messageParts: readonly TranscriptPart[], split: number) => {
  const prefix = foldAssistantTranscript(messageParts.slice(0, split));
  const { stepCount, partCount, lastSegment, fileChangeFingerprints } = summarizeTranscript({
    fold: prefix,
  });

  return {
    prefix,
    persisted: {
      persistedSteps: stepCount,
      persistedParts: partCount,
      lastSegment,
      fileChangeFingerprints,
    },
  };
};

const boundaryOfRows = ({ message }: ReturnType<typeof rowsAt>) =>
  boundaryFromPersisted({
    persistedSteps: message.persistedSteps,
    persistedParts: message.persistedParts,
    lastSegment: message.transcriptSummary.lastSegment,
    fileChangeFingerprints: message.transcriptSummary.fileChangeFingerprints,
  });

describe("boundaryFromPersisted", () => {
  it.each(CASES)("rebuilds the fold boundary of $name at every step boundary", (testCase) => {
    for (const split of stepBoundaries(testCase.parts)) {
      const { prefix, persisted } = persistedAt(testCase.parts, split);

      expect(boundaryFromPersisted(persisted)).toStrictEqual(prefix.boundary);
    }
  });

  it.each(CASES)("continues the fold of $name from the persisted point", (testCase) => {
    for (const split of stepBoundaries(testCase.parts)) {
      const { prefix, persisted } = persistedAt(testCase.parts, split);
      const rest = testCase.parts.slice(split);

      expect(foldStep({ boundary: boundaryFromPersisted(persisted), parts: rest })).toStrictEqual(
        foldStep({ boundary: prefix.boundary, parts: rest }),
      );
    }
  });

  it.each(CASES)("continues $name's settled rows with the keys the full fold makes", (testCase) => {
    for (const split of stepBoundaries(testCase.parts)) {
      if (split === testCase.parts.length) continue;

      const rows = rowsAt({ messageParts: testCase.parts.slice(0, split), settled: true });
      const { lastSegment, chainCount } = rows.message.transcriptSummary;
      const after = ({ anchor }: { anchor: number }) => anchor > (lastSegment?.anchor ?? -1);
      const live = foldStep({
        boundary: boundaryOfRows(rows),
        parts: testCase.parts.slice(split),
      }).segments.filter(after);
      const full = rowsAt({ messageParts: testCase.parts, settled: false }).segments.filter(
        (segment) => segment.kind !== "footer" && after(segment),
      );
      const [, liveOrdinals] = Array.mapAccum(live, chainCount, (ordinal, { kind }) =>
        kind === "chain" ? [ordinal + 1, ordinal] : [ordinal, null],
      );

      expect(live.map(({ anchor, kind }) => [anchor, kind])).toStrictEqual(
        full.map(({ anchor, kind }) => [anchor, kind]),
      );
      expect(liveOrdinals).toStrictEqual(full.map(({ summary }) => summary?.chainOrdinal ?? null));
    }
  });

  it("dedupes repeated file changes across the boundary the way the full fold does", () => {
    const messageParts = GOLDEN.repeatedFileChanges;

    for (const split of stepBoundaries(messageParts)) {
      const live = foldStep({
        boundary: boundaryOfRows(
          rowsAt({ messageParts: messageParts.slice(0, split), settled: true }),
        ),
        parts: messageParts.slice(split),
      }).items;
      const full = rowsAt({ messageParts, settled: false }).items.filter(
        ({ partIndex }) => partIndex >= split,
      );
      const shown = (items: ReadonlyArray<{ hidden: boolean }>) =>
        items.filter(({ hidden }) => !hidden).length;

      expect(shown(live)).toBe(shown(full));
      expect(live.map(({ partIndex, hidden }) => [partIndex, hidden])).toStrictEqual(
        full.map(({ partIndex, hidden }) => [partIndex, hidden]),
      );
    }

    expect(
      rowsAt({ messageParts, settled: false }).items.map(({ partIndex, hidden }) => [
        partIndex,
        hidden,
      ]),
    ).toStrictEqual([
      [0, true],
      [1, false],
      [2, true],
      [3, false],
      [4, true],
      [5, true],
    ]);
  });

  it("re-opens a chain dropped at settle time at its own anchor when the turn continues", () => {
    const boundary = boundaryOfRows(
      rowsAt({ messageParts: GOLDEN.danglingStep.slice(0, 4), settled: true }),
    );

    expect(boundary).toMatchObject({ partCount: 4, stepCount: 2, spanAnchor: 2, openChain: null });
    expect(
      foldStep({ boundary, parts: GOLDEN.danglingStep.slice(4) }).segments.map(
        ({ kind, anchor }) => `${kind}:${anchor}`,
      ),
    ).toStrictEqual(["chain:2", "text:6"]);
  });

  it("starts from nothing when no segment is persisted", () => {
    expect(
      boundaryFromPersisted({
        persistedSteps: 0,
        persistedParts: 0,
        lastSegment: null,
        fileChangeFingerprints: [],
      }),
    ).toStrictEqual({
      partCount: 0,
      stepCount: 0,
      spanAnchor: 0,
      openChain: null,
      fileChangeFingerprints: [],
    });
  });

  it("reopens the pending placeholder chain with its start time", () => {
    const pending = pendingTurnRows({
      conversationId: "conversation",
      parentEvent: { id: "turnevent", sortPath: "0001" },
      messageId: "m1",
      startedAt: 1000,
    });

    expect(boundaryOfRows(pending)).toStrictEqual({
      partCount: 0,
      stepCount: 0,
      spanAnchor: 0,
      openChain: {
        kind: "chain",
        anchor: 0,
        complete: false,
        firstStepIndex: 0,
        lastStepIndex: 0,
        startedAt: 1000,
      },
      fileChangeFingerprints: [],
    });
  });

  it("starts the next span after a persisted closer", () => {
    const boundary = boundaryFromPersisted({
      persistedSteps: 1,
      persistedParts: 3,
      lastSegment: {
        anchor: 2,
        kind: "text",
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: null,
      },
      fileChangeFingerprints: ["a", "b"],
    });

    expect(boundary).toStrictEqual({
      partCount: 3,
      stepCount: 1,
      spanAnchor: 3,
      openChain: null,
      fileChangeFingerprints: ["a", "b"],
    });
  });
});
