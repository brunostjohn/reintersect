/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  attemptsFor,
  canAttach,
  NO_RECONNECTS,
  RECONNECT_MAX_ATTEMPTS,
  RECONNECT_MAX_DELAY_MS,
  RECONNECT_SETTLE_DELAY_MS,
  reconnectDelayMs,
  reconnectDue,
  reconnectsExhausted,
  resumeQuery,
  resumeTargetOf,
} from "./streamReconnect";

const due = {
  streamId: "stream-1",
  status: "error" as const,
  attaching: false,
  suspended: false,
  attempts: 0,
};

describe("reconnectDelayMs", () => {
  it("attaches straight away to a stream it never reached", () => {
    expect(reconnectDelayMs({ attempts: 3, hasAttachedToStream: false, random: () => 1 })).toBe(0);
  });

  it("settles, then backs off with jitter capped at the max delay", () => {
    expect(reconnectDelayMs({ attempts: 0, hasAttachedToStream: true, random: () => 0 })).toBe(
      RECONNECT_SETTLE_DELAY_MS,
    );
    expect(reconnectDelayMs({ attempts: 2, hasAttachedToStream: true, random: () => 0.5 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + 2000,
    );
    expect(reconnectDelayMs({ attempts: 10, hasAttachedToStream: true, random: () => 0.999 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + Math.floor(0.999 * RECONNECT_MAX_DELAY_MS),
    );
  });
});

describe("attemptsFor", () => {
  it("counts attempts only for the current stream", () => {
    const record = { streamId: "stream-1", attempts: 3 };

    expect(attemptsFor(record, "stream-1")).toBe(3);
    expect(attemptsFor(record, "stream-2")).toBe(0);
    expect(attemptsFor(record, null)).toBe(0);
    expect(attemptsFor(NO_RECONNECTS, "stream-1")).toBe(0);
  });
});

describe("reconnectDue", () => {
  it("reattaches an idle chat while the run is still streaming", () => {
    expect(reconnectDue(due)).toBe(true);
    expect(reconnectDue({ ...due, status: "ready" })).toBe(true);
  });

  it("waits while attached, stopping, finished or out of attempts", () => {
    expect(reconnectDue({ ...due, status: "streaming" })).toBe(false);
    expect(reconnectDue({ ...due, status: "submitted" })).toBe(false);
    expect(reconnectDue({ ...due, attaching: true })).toBe(false);
    expect(reconnectDue({ ...due, suspended: true })).toBe(false);
    expect(reconnectDue({ ...due, streamId: null })).toBe(false);
    expect(reconnectDue({ ...due, attempts: RECONNECT_MAX_ATTEMPTS })).toBe(false);
  });
});

describe("reconnectsExhausted", () => {
  it("is exhausted only for an idle chat on a live stream past the attempt budget", () => {
    expect(reconnectsExhausted({ ...due, attempts: RECONNECT_MAX_ATTEMPTS })).toBe(true);
    expect(reconnectsExhausted({ ...due, attempts: RECONNECT_MAX_ATTEMPTS - 1 })).toBe(false);
    expect(
      reconnectsExhausted({ ...due, status: "streaming", attempts: RECONNECT_MAX_ATTEMPTS }),
    ).toBe(false);
    expect(reconnectsExhausted({ ...due, streamId: null, attempts: RECONNECT_MAX_ATTEMPTS })).toBe(
      false,
    );
  });
});

describe("canAttach", () => {
  it("lets a foreground wake reattach even after the backoff ran out", () => {
    expect(canAttach(due)).toBe(true);
    expect(canAttach({ ...due, attaching: true })).toBe(false);
    expect(canAttach({ ...due, status: "streaming" })).toBe(false);
  });
});

describe("resumeTargetOf", () => {
  it("targets the latest persisted assistant message", () => {
    expect(
      resumeTargetOf([
        { assistantMessage: { id: "reply-1", persistedSteps: 4 } },
        { assistantMessage: null },
        { assistantMessage: { id: "reply-2", persistedSteps: 2 } },
        {},
      ]),
    ).toEqual({ messageId: "reply-2", persistedSteps: 2 });
  });

  it("has no target before any reply persisted", () => {
    expect(resumeTargetOf([{ assistantMessage: null }, {}])).toBeUndefined();
  });
});

describe("resumeQuery", () => {
  it("waits for the stream and replays only the steps after the persisted ones", () => {
    expect(resumeQuery({ messageId: "reply 2", persistedSteps: 3 })).toBe(
      "?wait=1&message=reply%202&step=3",
    );
  });

  it("only waits when nothing persisted yet", () => {
    expect(resumeQuery(undefined)).toBe("?wait=1");
  });
});
