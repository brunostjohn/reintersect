import { describe, expect, it } from "vitest";
import { hasUnreadResponse, isResponseRead } from "./unreadResponse";

const facts = (overrides: Partial<Parameters<typeof hasUnreadResponse>[0]> = {}) => ({
  lastReadAt: 200,
  markedUnreadAt: null,
  lastRespondedAt: 100,
  isStreaming: false,
  ...overrides,
});

describe("isResponseRead", () => {
  it("reads a conversation whose last response predates the last read", () => {
    expect(isResponseRead(facts())).toBe(true);
    expect(isResponseRead(facts({ lastRespondedAt: 200 }))).toBe(true);
  });

  it("keeps a newer response unread", () => {
    expect(isResponseRead(facts({ lastRespondedAt: 201 }))).toBe(false);
  });

  it("never reads a conversation the member marked unread", () => {
    expect(isResponseRead(facts({ markedUnreadAt: 50 }))).toBe(false);
  });

  it("treats a conversation with no read state as unread once answered", () => {
    expect(isResponseRead(facts({ lastReadAt: 0 }))).toBe(false);
    expect(isResponseRead(facts({ lastReadAt: 0, lastRespondedAt: 0 }))).toBe(true);
  });
});

describe("hasUnreadResponse", () => {
  it("is the inverse of the read rule while nothing streams", () => {
    expect(hasUnreadResponse(facts())).toBe(false);
    expect(hasUnreadResponse(facts({ lastRespondedAt: 201 }))).toBe(true);
    expect(hasUnreadResponse(facts({ markedUnreadAt: 50 }))).toBe(true);
  });

  it("never reports a streaming conversation as unread", () => {
    expect(hasUnreadResponse(facts({ lastRespondedAt: 201, isStreaming: true }))).toBe(false);
    expect(hasUnreadResponse(facts({ markedUnreadAt: 50, isStreaming: true }))).toBe(false);
  });
});
