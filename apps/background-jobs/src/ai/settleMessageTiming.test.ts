import type { AgentMessageTiming, AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { settleMessageTiming } from "./settleMessageTiming";

const FINISHED_AT = 5000;

const assistant = (timing?: AgentMessageTiming) =>
  ({
    id: "message-1",
    role: "assistant",
    parts: [],
    ...(timing !== undefined && { metadata: { timing } }),
  }) as AgentUIMessage;

describe("settleMessageTiming", () => {
  it("returns the identical message when the stream recorded no timing", () => {
    const original = assistant();

    expect(settleMessageTiming(original, FINISHED_AT)).toBe(original);
  });

  it("closes a step the aborted stream left open", () => {
    const settled = settleMessageTiming(
      assistant({ startedAt: 1000, steps: [{ startedAt: 1000, finishedAt: 1000 }] }),
      FINISHED_AT,
    );

    expect(settled.metadata?.timing?.steps).toEqual([{ startedAt: 1000, finishedAt: FINISHED_AT }]);
    expect(settled.metadata?.timing?.finishedAt).toBe(FINISHED_AT);
  });

  it("leaves earlier closed steps and a recorded finish alone", () => {
    const settled = settleMessageTiming(
      assistant({
        startedAt: 1000,
        finishedAt: 3000,
        steps: [
          { startedAt: 1000, finishedAt: 2000 },
          { startedAt: 2000, finishedAt: 3000 },
        ],
      }),
      FINISHED_AT,
    );

    expect(settled.metadata?.timing).toEqual({
      startedAt: 1000,
      finishedAt: 3000,
      steps: [
        { startedAt: 1000, finishedAt: 2000 },
        { startedAt: 2000, finishedAt: 3000 },
      ],
    });
  });

  it("closes only the trailing step when an earlier one was left open", () => {
    const settled = settleMessageTiming(
      assistant({
        startedAt: 1000,
        steps: [
          { startedAt: 1000, finishedAt: 1000 },
          { startedAt: 2000, finishedAt: 2000 },
        ],
      }),
      FINISHED_AT,
    );

    expect(settled.metadata?.timing?.steps).toEqual([
      { startedAt: 1000, finishedAt: 1000 },
      { startedAt: 2000, finishedAt: FINISHED_AT },
    ]);
  });
});
