import { describe, expect, it } from "vitest";
import {
  resolveLostConnectionError,
  resolveTransportError,
  resolveVisibleChatError,
} from "./transportError";

const chatError = new Error("boom");

describe("resolveVisibleChatError", () => {
  it("suppresses the error while a live stream still has reconnect attempts", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: "stream-1",
        hasExhaustedReconnects: false,
      }),
    ).toBeUndefined();
  });

  it("passes the error through once reconnects are exhausted", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: "stream-1",
        hasExhaustedReconnects: true,
      }),
    ).toBe(chatError);
  });

  it("passes the error through when no stream is live", () => {
    expect(
      resolveVisibleChatError({ chatError, ongoingStreamId: null, hasExhaustedReconnects: false }),
    ).toBe(chatError);
  });

  it("stays empty without an error", () => {
    expect(
      resolveVisibleChatError({
        chatError: undefined,
        ongoingStreamId: null,
        hasExhaustedReconnects: false,
      }),
    ).toBeUndefined();
  });
});

describe("resolveLostConnectionError", () => {
  it("only surfaces after exhaustion", () => {
    expect(
      resolveLostConnectionError({ hasExhaustedReconnects: false, agentNoun: "agent" }),
    ).toBeUndefined();
    expect(
      resolveLostConnectionError({ hasExhaustedReconnects: true, agentNoun: "agent" })?.title,
    ).toBe("Lost connection to the agent");
  });
});

describe("resolveTransportError", () => {
  const lostConnectionError = resolveLostConnectionError({
    hasExhaustedReconnects: true,
    agentNoun: "agent",
  });

  it("prefers the lost-connection card over the generic chat error", () => {
    expect(
      resolveTransportError({
        devSimulatedError: null,
        sendRejection: undefined,
        lostConnectionError,
        chatError,
        agentNoun: "agent",
      })?.title,
    ).toBe("Lost connection to the agent");
  });

  it("resolves nothing when the chat error is suppressed mid-retry", () => {
    expect(
      resolveTransportError({
        devSimulatedError: null,
        sendRejection: undefined,
        lostConnectionError: undefined,
        chatError: resolveVisibleChatError({
          chatError,
          ongoingStreamId: "stream-1",
          hasExhaustedReconnects: false,
        }),
        agentNoun: "agent",
      }),
    ).toBeUndefined();
  });

  it("falls back to the generic card for a dead-turn error", () => {
    expect(
      resolveTransportError({
        devSimulatedError: null,
        sendRejection: undefined,
        lostConnectionError: undefined,
        chatError,
        agentNoun: "agent",
      })?.title,
    ).toBe("Reintersect couldn't reach the agent");
  });
});
