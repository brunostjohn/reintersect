/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatCallEvent } from "./chatCallEvent";
import type { ChatCallState } from "./types";
import { callEventState, callMinutes } from "./chatCallEvent";

const call = (overrides: Partial<ChatCallState> = {}): ChatCallState => ({
  status: "live",
  ringOutcome: null,
  startedAt: null,
  durationSeconds: null,
  headline: null,
  ...overrides,
});

const event = (overrides: Partial<ChatCallEvent> = {}): ChatCallEvent => ({
  kind: "call",
  callId: "call-1",
  phase: "started",
  partnerMemberId: "member-kai",
  call: call(),
  ...overrides,
});

const DECLINED = event({
  phase: "ended",
  call: call({ status: "ended", ringOutcome: "declined" }),
});

describe("callEventState", () => {
  it.each([
    {
      name: "a ringing call",
      input: event({ call: call({ status: "scheduled" }) }),
      state: "ringing",
    },
    { name: "a call not loaded yet", input: event({ call: null }), state: "ringing" },
    { name: "a live call", input: event(), state: "live" },
    {
      name: "a started call that ended",
      input: event({ call: call({ status: "ended" }) }),
      state: "ended",
    },
    { name: "an ended call", input: event({ phase: "ended" }), state: "ended" },
    { name: "a missed call", input: event({ phase: "missed" }), state: "missed" },
    { name: "a recap", input: event({ phase: "recap" }), state: "recap" },
    {
      name: "a call planned for later",
      input: event({ phase: "scheduled", call: call({ status: "scheduled" }) }),
      state: "scheduled",
    },
    {
      name: "a planned call not loaded yet",
      input: event({ phase: "scheduled", call: null }),
      state: "scheduled",
    },
    {
      name: "a planned call someone has joined",
      input: event({ phase: "scheduled", call: call({ status: "live" }) }),
      state: "live",
    },
    {
      name: "a planned call that was cancelled",
      input: event({ phase: "scheduled", call: call({ status: "cancelled" }) }),
      state: "cancelled",
    },
    {
      name: "a planned call that ended before its row moved on",
      input: event({ phase: "scheduled", call: call({ status: "ended" }) }),
      state: "ended",
    },
  ])("reads $name the same way for both people", ({ input, state }) => {
    expect(callEventState(input, { caller: true })).toBe(state);
    expect(callEventState(input, { caller: false })).toBe(state);
  });

  it("tells only the callee that they declined", () => {
    expect(callEventState(DECLINED, { caller: false })).toBe("declined");
  });

  it("shows the caller a declined ring as no answer", () => {
    expect(callEventState(DECLINED, { caller: true })).toBe("missed");
  });
});

describe("callMinutes", () => {
  it.each([
    { durationSeconds: null, minutes: null },
    { durationSeconds: 12, minutes: 1 },
    { durationSeconds: 125, minutes: 2 },
  ])("rounds $durationSeconds seconds to $minutes", ({ durationSeconds, minutes }) => {
    expect(callMinutes(call({ durationSeconds }))).toBe(minutes);
  });

  it("has no length before the call loads", () => {
    expect(callMinutes(null)).toBeNull();
  });
});
