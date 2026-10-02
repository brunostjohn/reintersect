import type { TranscriptPart, TranscriptTierRows } from "@reintersect/database/agentTranscript";
import type { TranscriptRowCache } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { transcriptRowFingerprints, transcriptRows } from "@reintersect/database/agentTranscript";
import { Array, Option } from "effect";
import { vi } from "vitest";
import { transcriptStepRows } from "./stepRows";

const fingerprinted = vi.hoisted(() => ({ rows: 0 }));

vi.mock("@reintersect/database/agentTranscript", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/database/agentTranscript")>();

  return {
    ...original,
    transcriptRowFingerprints: (rows: TranscriptTierRows) => {
      fingerprinted.rows +=
        rows.segments.length + rows.events.length + rows.items.length + rows.details.length;

      return original.transcriptRowFingerprints(rows);
    },
  };
});

const CONVERSATION_ID = "step-rows-chat";

const MESSAGE_ID = "step-rows-reply";

const PARENT_EVENT = { id: "01JSTEPROWSPARENTEVENT0000", sortPath: "01JSTEPROWSPARENTEVENT0000" };

const parts = (...values: unknown[]) => values as TranscriptPart[];

interface Snapshot {
  readonly parts: readonly TranscriptPart[];
  readonly metadata?: unknown;
}

const timingOf = (stepCount: number, finished = false) => ({
  timing: {
    startedAt: 0,
    ...(finished ? { finishedAt: stepCount * 10 } : {}),
    steps: Array.makeBy(stepCount, (index) => ({
      startedAt: index * 10,
      finishedAt: index * 10 + 5,
    })),
  },
});

const stepStart = (index: number) => ({ type: "step-start", startedAt: index * 10 });

const searched = (id: string) => ({
  type: "tool-SearchConnectorTools",
  state: "output-available",
  toolCallId: id,
  input: { query: id },
  output: { tools: [] },
});

const edited = (id: string) => ({
  type: "tool-EditFile",
  state: "output-available",
  toolCallId: id,
  input: { path: "src/app.ts" },
  output: {
    summary: "Edited src/app.ts",
    changes: [{ path: "src/app.ts", status: "modified", patch: "@@ -1 +1 @@\n-a\n+b" }],
  },
});

const QUESTION = {
  type: "tool-multiChoice",
  state: "input-available",
  toolCallId: "choice-1",
  input: { questions: [] },
};

const ANSWERED = { ...QUESTION, state: "output-available", output: { answers: ["Yes"] } };

const RETRYING = {
  type: "data-agentError",
  id: "agent-error",
  data: { kind: "provider-overloaded", phase: "retrying", title: "Busy", retryable: true },
};

const RECOVERED = { ...RETRYING, data: { ...RETRYING.data, phase: "recovered" } };

const STEPS = [
  parts(stepStart(0), { type: "reasoning", state: "done", text: "**Planning**" }, searched("a")),
  parts(stepStart(1), { type: "text", state: "done", text: "Found the tools." }),
  parts(stepStart(2), QUESTION, { type: "reasoning", state: "done", text: "**Asking**" }),
  parts(stepStart(3), edited("edit-1")),
  parts(stepStart(4), edited("edit-2"), { type: "text", state: "done", text: "Edited it." }),
  parts(stepStart(5), RETRYING),
  parts(stepStart(6), { type: "reasoning", state: "done", text: "**Back on it**" }),
  parts(
    stepStart(7),
    { type: "text", state: "done", text: "Done for now." },
    { type: "source-url", sourceId: "source-1", url: "https://example.com" },
  ),
  parts(stepStart(8), { type: "reasoning", state: "done", text: "**Reporting**" }),
  parts(stepStart(9), {
    type: "tool-ReportProgress",
    state: "output-available",
    toolCallId: "progress-1",
    input: { update: "Halfway there." },
    output: {},
  }),
  parts(stepStart(10), {
    type: "tool-TaskComplete",
    state: "input-available",
    toolCallId: "complete-1",
    input: { summary: "Shipped the change." },
  }),
];

const through = (stepCount: number) => Array.flatten(Array.take(STEPS, stepCount));

const swapping = (snapshot: readonly TranscriptPart[], swaps: ReadonlyMap<unknown, unknown>) =>
  Array.map(snapshot, (part) => (swaps.get(part) ?? part) as TranscriptPart);

const answered = (stepCount: number) => ({
  parts: swapping(through(stepCount), new Map([[QUESTION, ANSWERED]])),
  metadata: timingOf(stepCount),
});

const recovered = (stepCount: number, finished = false) => ({
  parts: swapping(
    through(stepCount),
    new Map<unknown, unknown>([
      [QUESTION, ANSWERED],
      [RETRYING, RECOVERED],
    ]),
  ),
  metadata: timingOf(stepCount, finished),
});

const SNAPSHOTS: ReadonlyArray<Snapshot> = [
  { parts: through(1), metadata: timingOf(1) },
  { parts: through(2), metadata: timingOf(2) },
  { parts: through(3), metadata: timingOf(3) },
  { parts: through(4), metadata: timingOf(4) },
  answered(5),
  answered(6),
  answered(7),
  recovered(8),
  recovered(9),
  recovered(8),
  recovered(9),
  recovered(10),
  recovered(7),
  recovered(11, true),
];

const shared = (snapshot: Snapshot) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, ...snapshot },
    settled: false,
  });

const stepped = (snapshot: Snapshot, cache: Option.Option<TranscriptRowCache>) =>
  transcriptStepRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, ...snapshot },
    cache,
  });

const LONG_STEP_COUNT = 200;

const longStep = (index: number) =>
  parts(
    stepStart(index),
    { type: "reasoning", state: "done", text: `**Step ${index}**` },
    searched(`search-${index}`),
    ...(index % 10 === 9 ? [{ type: "text", state: "done", text: `Checkpoint ${index}.` }] : []),
  );

const LONG_STEPS = Array.makeBy(LONG_STEP_COUNT, longStep);

describe("transcriptStepRows", () => {
  it("builds the same rows and fingerprints as a full fold across rewrites and trims", () => {
    const [, results] = Array.mapAccum(
      SNAPSHOTS,
      Option.none<TranscriptRowCache>(),
      (cache, snapshot) => {
        const result = stepped(snapshot, cache);

        return [Option.some(result.cache), { result, expected: shared(snapshot) }] as const;
      },
    );

    for (const { result, expected } of results) {
      expect(result.rows).toStrictEqual(expected);
      expect(result.fingerprints).toStrictEqual(transcriptRowFingerprints(expected));
    }
  });

  it("fingerprints only the open steps of a long turn, never the frozen rows", () => {
    const [, counts] = Array.mapAccum(
      Array.range(1, LONG_STEP_COUNT),
      Option.none<TranscriptRowCache>(),
      (cache, stepCount) => {
        const snapshot = {
          parts: Array.flatten(Array.take(LONG_STEPS, stepCount)),
          metadata: timingOf(stepCount),
        };

        fingerprinted.rows = 0;

        const result = stepped(snapshot, cache);
        const counted = fingerprinted.rows;

        if (stepCount % 50 === 0) expect(result.rows).toStrictEqual(shared(snapshot));

        return [Option.some(result.cache), { counted, total: result.fingerprints.size }] as const;
      },
    );

    expect(counts.at(-1)?.total).toBeGreaterThan(1000);
    expect(Math.max(...Array.map(Array.drop(counts, 1), ({ counted }) => counted))).toBeLessThan(
      40,
    );
  });
});
