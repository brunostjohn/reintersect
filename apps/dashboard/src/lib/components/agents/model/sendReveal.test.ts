import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSendRevealDelayMs, markSendReveal } from "$lib/components/agents/model/sendReveal";

const CHAIN_HOLD_MIN_MS = 2000;
const CHAIN_HOLD_MAX_MS = 3000;
const USER_MESSAGE_REVEAL_MS = 200;
const REANCHOR_MS = 1000;
const VALIDITY_MS = 6000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("sendReveal", () => {
  it("reveals the user message immediately and holds the chain for seconds", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    markSendReveal({ userMessageId: "user-a", assistantMessageId: "assistant-a" });

    expect(getSendRevealDelayMs("user-a")).toBe(0);
    expect(getSendRevealDelayMs("assistant-a")).toBe(2500);
  });

  it("hands back the instant the chain is due so the turn can be anchored to it", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const startedAt = markSendReveal({
      userMessageId: "user-z",
      assistantMessageId: "assistant-z",
    });

    expect(startedAt).toBe(Date.now() + 2500);
    expect(startedAt - Date.now()).toBe(getSendRevealDelayMs("assistant-z"));
  });

  it("jitters the hold within 2-3s across sends", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(1);

    markSendReveal({ userMessageId: "user-b", assistantMessageId: "assistant-b" });
    markSendReveal({ userMessageId: "user-c", assistantMessageId: "assistant-c" });

    expect(getSendRevealDelayMs("assistant-b")).toBe(CHAIN_HOLD_MIN_MS);
    expect(getSendRevealDelayMs("assistant-c")).toBe(CHAIN_HOLD_MAX_MS);
  });

  it("ignores a message that was never sent from this tab", () => {
    expect(getSendRevealDelayMs("assistant-elsewhere")).toBeUndefined();
  });

  it("plays the whole sequence when the rows mount late, not a truncated one", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    markSendReveal({ userMessageId: "user-d", assistantMessageId: "assistant-d" });
    vi.setSystemTime(900);

    expect(getSendRevealDelayMs("user-d")).toBe(0);
    expect(getSendRevealDelayMs("assistant-d")).toBe(2500);
  });

  it("resumes mid-flight so a remount does not restart the hold", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    markSendReveal({ userMessageId: "user-e", assistantMessageId: "assistant-e" });
    expect(getSendRevealDelayMs("assistant-e")).toBe(2500);

    vi.setSystemTime(400);

    expect(getSendRevealDelayMs("assistant-e")).toBe(2100);
  });

  it("replays for a row rebuilt right after the send, when the list keys off the new conversation", () => {
    markSendReveal({ userMessageId: "user-f", assistantMessageId: "assistant-f" });
    expect(getSendRevealDelayMs("user-f")).toBe(0);

    vi.setSystemTime(USER_MESSAGE_REVEAL_MS + 50);

    expect(getSendRevealDelayMs("user-f")).toBe(0);
  });

  it("does not re-hide a revealed row remounted after the re-anchor window", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    markSendReveal({ userMessageId: "user-g", assistantMessageId: "assistant-g" });
    expect(getSendRevealDelayMs("user-g")).toBe(0);

    vi.setSystemTime(REANCHOR_MS + 1);

    expect(getSendRevealDelayMs("user-g")).toBe(-REANCHOR_MS - 1);
    expect(getSendRevealDelayMs("assistant-g")).toBe(2500 - REANCHOR_MS - 1);
  });

  it("abandons a send whose rows never mounted within the validity window", () => {
    markSendReveal({ userMessageId: "user-h", assistantMessageId: "assistant-h" });
    vi.setSystemTime(VALIDITY_MS + 1);

    expect(getSendRevealDelayMs("user-h")).toBeUndefined();
    expect(getSendRevealDelayMs("assistant-h")).toBeUndefined();
  });

  it("stops replaying once the send is no longer recent", () => {
    markSendReveal({ userMessageId: "user-i", assistantMessageId: "assistant-i" });
    expect(getSendRevealDelayMs("user-i")).toBe(0);

    vi.setSystemTime(VALIDITY_MS + 1);

    expect(getSendRevealDelayMs("user-i")).toBeUndefined();
  });
});
