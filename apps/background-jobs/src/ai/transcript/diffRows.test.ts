import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import {
  diffTranscriptRows,
  transcriptRowFingerprints,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import { diffFingerprintedRows } from "./diffRows";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const rowsOf = (messageParts: readonly TranscriptPart[]) =>
  transcriptRows({
    conversationId: "diff-rows-chat",
    parentEvent: { id: "01JDIFFROWSPARENTEVENT0000", sortPath: "01JDIFFROWSPARENTEVENT0000" },
    message: { id: "diff-rows-reply", parts: messageParts },
    settled: false,
  });

const QUESTION = {
  type: "tool-multiChoice",
  state: "input-available",
  toolCallId: "choice-1",
  input: { questions: [] },
};

const ASKED = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  QUESTION,
);

const ANSWERED = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { ...QUESTION, state: "output-available", output: { answers: [] } },
  { type: "step-start", startedAt: 2000 },
  { type: "text", state: "done", text: "Thanks." },
);

const CASES = [
  { previous: new Map<string, string>(), next: ANSWERED },
  { previous: transcriptRowFingerprints(rowsOf(ASKED)), next: ANSWERED },
  { previous: transcriptRowFingerprints({ ...rowsOf(ASKED), events: [] }), next: ANSWERED },
  { previous: transcriptRowFingerprints(rowsOf(ANSWERED)), next: ASKED },
];

describe("diffFingerprintedRows", () => {
  it("matches the shared diff for creates, rewrites, stored rows and trims", () => {
    for (const { previous, next } of CASES) {
      const rows = rowsOf(next);

      expect(
        diffFingerprintedRows({ previous, rows, fingerprints: transcriptRowFingerprints(rows) }),
      ).toStrictEqual(diffTranscriptRows({ previous, next: rows }));
    }
  });
});
