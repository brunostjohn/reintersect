import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { RunPhase } from "./types";
import { GENERATION_REQUEST_STALE_MS } from "@reintersect/zero/mutations";
import { describe, expect, it } from "vitest";
import { getLastAssistantMessage, getRunPhase, isRunAttentionPhase } from "./runPhase";

const NOW = 1_700_000_000_000;

const message = (parts: unknown[]) =>
  ({ id: "assistant-1", role: "assistant", parts }) as unknown as AgentUIMessage;

const pendingQuestion = message([
  {
    type: "tool-multiChoice",
    toolCallId: "ask-1",
    state: "input-available",
    input: { questions: [] },
  },
]);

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
        lastMessage: pendingQuestion,
        nowMs: NOW,
      }),
    ).toBe("running");
  });

  it("is queued while the pending marker is fresh and settles once it is stale", () => {
    expect(
      getRunPhase({
        run: run({ generationRequestedAt: NOW - 1000 }),
        lastMessage: undefined,
        nowMs: NOW,
      }),
    ).toBe("queued");
    expect(
      getRunPhase({
        run: run({ generationRequestedAt: NOW - GENERATION_REQUEST_STALE_MS - 1 }),
        lastMessage: undefined,
        nowMs: NOW,
      }),
    ).toBe("settled");
  });

  it("reports a failed last turn before looking for pending questions", () => {
    expect(
      getRunPhase({ run: run({ hasError: true }), lastMessage: pendingQuestion, nowMs: NOW }),
    ).toBe("failed");
  });

  it("is awaiting while the last assistant turn holds an unanswered client tool", () => {
    expect(getRunPhase({ run: run(), lastMessage: pendingQuestion, nowMs: NOW })).toBe("awaiting");
    expect(
      getRunPhase({
        run: run(),
        lastMessage: message([{ type: "text", text: "Done.", state: "done" }]),
        nowMs: NOW,
      }),
    ).toBe("settled");
  });
});

describe("getLastAssistantMessage", () => {
  it("returns nothing when the run has no assistant message yet", () => {
    expect(getLastAssistantMessage({ assistantMessages: [] })).toBeUndefined();
  });

  it("settles the stored message's streaming parts", () => {
    const settled = getLastAssistantMessage({
      assistantMessages: [
        {
          message: message([{ type: "text", text: "Half", state: "streaming" }]),
        } as never,
      ],
    });

    expect(settled?.parts[0]).toMatchObject({ type: "text", text: "Half" });
    expect(settled?.parts[0]).not.toMatchObject({ state: "streaming" });
  });
});

describe("isRunAttentionPhase", () => {
  it("counts queued, running, and awaiting as attention-worthy", () => {
    const phases: RunPhase[] = ["queued", "running", "awaiting", "failed", "settled"];

    expect(phases.map(isRunAttentionPhase)).toStrictEqual([true, true, true, false, false]);
  });
});
