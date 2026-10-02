import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { canRegenerateMessage, canRetryMessage } from "./canRegenerate";

const settledTail = {
  messageId: "assistant-1",
  lastAssistantMessageId: "assistant-1",
  isAwaitingUser: false,
  turnSettled: true,
  latestTurnCompacted: false,
};

describe("canRetryMessage", () => {
  it("retries only the settled last reply outside a compaction checkpoint", () => {
    expect(canRetryMessage(settledTail)).toBe(true);
    expect(canRetryMessage({ ...settledTail, lastAssistantMessageId: "assistant-2" })).toBe(false);
    expect(canRetryMessage({ ...settledTail, turnSettled: false })).toBe(false);
    expect(canRetryMessage({ ...settledTail, latestTurnCompacted: true })).toBe(false);
  });

  it("never retries a reply that is waiting on the member", () => {
    expect(canRetryMessage({ ...settledTail, isAwaitingUser: true })).toBe(false);
  });
});

describe("canRegenerateMessage", () => {
  it.each([
    ["reintersect", true],
    ["claudeCode", false],
    ["codex", false],
  ] as const)("regenerates a %s reply: %s", (type, expected) => {
    expect(canRegenerateMessage({ ...settledTail, capabilities: AGENT_CAPABILITIES[type] })).toBe(
      expected,
    );
  });

  it("never regenerates a reply that cannot be retried", () => {
    expect(
      canRegenerateMessage({
        ...settledTail,
        turnSettled: false,
        capabilities: AGENT_CAPABILITIES.reintersect,
      }),
    ).toBe(false);
  });
});
