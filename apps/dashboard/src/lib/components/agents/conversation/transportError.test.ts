import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "vitest";
import {
  hasLandedReply,
  isNetworkError,
  readableErrorDetail,
  resolveLostConnectionError,
  resolveTransportError,
  resolveVisibleChatError,
} from "./transportError";

const chatError = new Error("boom");
const networkError = new TypeError("Failed to fetch");
const serverError = new Error('No open repository has the ID ".".');

const message = (overrides: Record<string, unknown>) =>
  ({ id: "m2", role: "assistant", parts: [], ...overrides }) as unknown as AgentUIMessage;
const landedReply = message({ metadata: { timing: { startedAt: 1, finishedAt: 2, steps: [] } } });
const partialReply = message({ parts: [{ type: "text", text: "Half", state: "streaming" }] });
const erroredReply = (phase: "failed" | "recovered") =>
  message({
    parts: [
      {
        type: "data-agentError",
        id: "agent-error",
        data: { kind: "internal", phase, provider: null, title: "Failed", retryable: true },
      },
    ],
  });

const transportOptions = {
  devSimulatedError: null,
  sendRejection: undefined,
  lostConnectionError: undefined,
  agentNoun: "agent",
};

describe("resolveVisibleChatError", () => {
  it("suppresses the error while a live stream still has reconnect attempts", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: "stream-1",
        hasExhaustedReconnects: false,
        errorFollowsLandedReply: false,
      }),
    ).toBeUndefined();
  });

  it("passes the error through once reconnects are exhausted", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: "stream-1",
        hasExhaustedReconnects: true,
        errorFollowsLandedReply: false,
      }),
    ).toBe(chatError);
  });

  it("passes the error through when no stream is live", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: null,
        hasExhaustedReconnects: false,
        errorFollowsLandedReply: false,
      }),
    ).toBe(chatError);
  });

  it("hides an error that arrived after the reply had already landed", () => {
    expect(
      resolveVisibleChatError({
        chatError,
        ongoingStreamId: null,
        hasExhaustedReconnects: false,
        errorFollowsLandedReply: true,
      }),
    ).toBeUndefined();
  });

  it("stays empty without an error", () => {
    expect(
      resolveVisibleChatError({
        chatError: undefined,
        ongoingStreamId: null,
        hasExhaustedReconnects: false,
        errorFollowsLandedReply: false,
      }),
    ).toBeUndefined();
  });
});

describe("hasLandedReply", () => {
  it("needs a trailing assistant message", () => {
    expect(hasLandedReply({ trailing: undefined, uiMessages: [landedReply] })).toBe(false);
    expect(hasLandedReply({ trailing: message({ role: "user" }), uiMessages: [landedReply] })).toBe(
      false,
    );
  });

  it("treats a reply with a finish time as landed", () => {
    expect(hasLandedReply({ trailing: landedReply, uiMessages: [] })).toBe(true);
  });

  it("falls back to the synced copy of the same reply", () => {
    expect(hasLandedReply({ trailing: partialReply, uiMessages: [landedReply] })).toBe(true);
    expect(hasLandedReply({ trailing: partialReply, uiMessages: [message({ id: "other" })] })).toBe(
      false,
    );
  });

  it("treats a reply that ended in a persisted failure as landed", () => {
    expect(hasLandedReply({ trailing: erroredReply("failed"), uiMessages: [] })).toBe(true);
    expect(hasLandedReply({ trailing: erroredReply("recovered"), uiMessages: [] })).toBe(false);
  });

  it("keeps a partial reply unlanded", () => {
    expect(hasLandedReply({ trailing: partialReply, uiMessages: [] })).toBe(false);
  });
});

describe("isNetworkError", () => {
  it("matches the fetch failures every browser reports as a TypeError", () => {
    expect(isNetworkError(networkError)).toBe(true);
    expect(isNetworkError(new TypeError("NetworkError when attempting to fetch resource."))).toBe(
      true,
    );
    expect(isNetworkError(new TypeError("Load failed"))).toBe(true);
  });

  it("ignores server errors and unrelated type errors", () => {
    expect(isNetworkError(new Error("Failed to fetch"))).toBe(false);
    expect(isNetworkError(new TypeError("x is not a function"))).toBe(false);
  });
});

describe("readableErrorDetail", () => {
  it("passes a plain server message through", () => {
    expect(readableErrorDetail(serverError)).toBe('No open repository has the ID ".".');
    expect(readableErrorDetail(new Error("  spaced  "))).toBe("spaced");
  });

  it("drops text the member cannot act on", () => {
    expect(readableErrorDetail(new Error("An error occurred."))).toBeUndefined();
    expect(readableErrorDetail(new Error(""))).toBeUndefined();
    expect(readableErrorDetail(new Error('{"_tag":"GenericError"}'))).toBeUndefined();
    expect(readableErrorDetail(new Error("<html>nope</html>"))).toBeUndefined();
    expect(readableErrorDetail(networkError)).toBeUndefined();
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
  const rejection = {
    kind: "internal",
    phase: "failed",
    provider: null,
    title: "Couldn't send that message",
    retryable: false,
  } as const;

  it("prefers the simulated card, then the send rejection, then the lost connection", () => {
    expect(
      resolveTransportError({
        ...transportOptions,
        devSimulatedError: rejection,
        sendRejection: rejection,
        lostConnectionError,
        chatError,
      })?.reason,
    ).toBe("simulated");
    expect(
      resolveTransportError({
        ...transportOptions,
        sendRejection: rejection,
        lostConnectionError,
        chatError,
      }),
    ).toStrictEqual({ data: rejection, reason: "send_rejected" });
    expect(
      resolveTransportError({ ...transportOptions, lostConnectionError, chatError }),
    ).toStrictEqual({ data: lostConnectionError, reason: "lost_connection" });
  });

  it("resolves nothing when the chat error is suppressed mid-retry", () => {
    expect(
      resolveTransportError({
        ...transportOptions,
        chatError: resolveVisibleChatError({
          chatError,
          ongoingStreamId: "stream-1",
          hasExhaustedReconnects: false,
          errorFollowsLandedReply: false,
        }),
      }),
    ).toBeUndefined();
  });

  it("keeps the unreachable card for a network failure", () => {
    const resolved = resolveTransportError({ ...transportOptions, chatError: networkError });

    expect(resolved?.reason).toBe("network");
    expect(resolved?.data.title).toBe("Reintersect couldn't reach the agent");
    expect(resolved?.data.detail).toMatch(/never made it through/);
  });

  it("shows the server's own message when the reply stopped early", () => {
    const resolved = resolveTransportError({ ...transportOptions, chatError: serverError });

    expect(resolved?.reason).toBe("server");
    expect(resolved?.data.title).toBe("The agent stopped before finishing");
    expect(resolved?.data.detail).toBe('No open repository has the ID ".".');
    expect(resolved?.data.detail).not.toMatch(/charged/);
  });

  it("falls back to a retry hint when the server said nothing useful", () => {
    expect(
      resolveTransportError({ ...transportOptions, chatError: new Error("An error occurred.") })
        ?.data.detail,
    ).toBe("Try again to pick the reply back up.");
  });
});
