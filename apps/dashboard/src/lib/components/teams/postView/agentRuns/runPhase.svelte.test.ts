import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { RunPhase } from "./types";
import { GENERATION_REQUEST_STALE_MS } from "@reintersect/zero/mutations";
import { describe, expect, it } from "vitest";
import {
  getLastAssistantMessage,
  getLastTranscriptSummary,
  getRunPhase,
  isRunAttentionPhase,
} from "./runPhase";

const NOW = 1_700_000_000_000;

const summary = (overrides: Partial<TranscriptSummary> = {}): TranscriptSummary => ({
  partCount: 1,
  stepCount: 1,
  lastSegment: null,
  chainCount: 0,
  pendingClientTools: [],
  outcome: null,
  latestProgress: null,
  latestActivity: null,
  citations: [],
  inlineAttachmentIds: [],
  fileChangeFingerprints: [],
  facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
  lastText: null,
  ...overrides,
});

const pendingQuestion = summary({
  pendingClientTools: [{ toolCallId: "ask-1", type: "tool-multiChoice", input: { questions: [] } }],
});

const run = (
  overrides: Partial<{
    ongoingStreamId: string | null;
    generationRequestedAt: number | null;
    hasError: boolean;
  }> = {},
) => ({ ongoingStreamId: null, generationRequestedAt: null, hasError: false, ...overrides });

describe("getRunPhase", () => {
  it("is running whenever a stream id is published", () => {
    expect(
      getRunPhase({
        run: run({ ongoingStreamId: "stream-1", hasError: true }),
        summary: pendingQuestion,
        nowMs: NOW,
      }),
    ).toBe("running");
  });

  it("is queued while the pending marker is fresh and settles once it is stale", () => {
    expect(
      getRunPhase({
        run: run({ generationRequestedAt: NOW - 1000 }),
        summary: undefined,
        nowMs: NOW,
      }),
    ).toBe("queued");
    expect(
      getRunPhase({
        run: run({ generationRequestedAt: NOW - GENERATION_REQUEST_STALE_MS - 1 }),
        summary: undefined,
        nowMs: NOW,
      }),
    ).toBe("settled");
  });

  it("reports a failed last turn before looking for pending questions", () => {
    expect(
      getRunPhase({ run: run({ hasError: true }), summary: pendingQuestion, nowMs: NOW }),
    ).toBe("failed");
  });

  it("is awaiting while the last assistant turn holds an unanswered client tool", () => {
    expect(getRunPhase({ run: run(), summary: pendingQuestion, nowMs: NOW })).toBe("awaiting");
    expect(getRunPhase({ run: run(), summary: summary(), nowMs: NOW })).toBe("settled");
  });

  it("is awaiting while the run waits on the member, even mid-stream", () => {
    expect(
      getRunPhase({
        run: run({ ongoingStreamId: "stream-1" }),
        summary: summary(),
        nowMs: NOW,
        waitsOnMember: true,
      }),
    ).toBe("awaiting");
  });
});

describe("getLastAssistantMessage", () => {
  it("returns nothing when the run has no assistant message yet", () => {
    expect(getLastAssistantMessage({ assistantMessages: [] })).toBeUndefined();
  });

  it("returns the stored metadata-only message", () => {
    const stored = { id: "assistant-1", role: "assistant", parts: [], metadata: {} };

    expect(
      getLastAssistantMessage({ assistantMessages: [{ message: stored } as never] }),
    ).toStrictEqual(stored);
  });
});

describe("getLastTranscriptSummary", () => {
  it("reads the newest assistant message's transcript summary", () => {
    const stored = summary({ latestProgress: { anchor: 2, update: "Halfway there." } });

    expect(
      getLastTranscriptSummary({ assistantMessages: [{ transcriptSummary: stored } as never] }),
    ).toStrictEqual(stored);
  });

  it("is empty before the run has an assistant message or a summary", () => {
    expect(getLastTranscriptSummary({ assistantMessages: [] })).toBeUndefined();
    expect(
      getLastTranscriptSummary({ assistantMessages: [{ transcriptSummary: null } as never] }),
    ).toBeUndefined();
  });
});

describe("isRunAttentionPhase", () => {
  it("counts queued, running, and awaiting as attention-worthy", () => {
    const phases: RunPhase[] = ["queued", "running", "awaiting", "failed", "settled"];

    expect(phases.map(isRunAttentionPhase)).toStrictEqual([true, true, true, false, false]);
  });
});
