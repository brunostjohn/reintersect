/// <reference types="jest" />

import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
import {
  isCallClosed,
  isRingingForViewer,
  isRingingOut,
  isUnanswered,
  isWithinRingWindow,
} from "./dmCallState";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/dmCall"),
);

const STARTED_AT = 1_800_000_000_000;

const CALLER = "member-ada";

const CALLEE = "member-sam";

const ring = {
  createdById: CALLER,
  createdAt: STARTED_AT,
  ringOutcome: null,
  status: "scheduled",
  scheduledFor: null,
} as const;

const participants = (calleePresent: boolean) => [
  { memberId: CALLER, present: true },
  { memberId: CALLEE, present: calleePresent },
];

describe("isWithinRingWindow", () => {
  it("rings for 45 seconds and stops on the boundary", () => {
    expect(isWithinRingWindow(STARTED_AT, STARTED_AT)).toBe(true);
    expect(isWithinRingWindow(STARTED_AT, STARTED_AT + DM_CALL_RING_MS - 1)).toBe(true);
    expect(isWithinRingWindow(STARTED_AT, STARTED_AT + DM_CALL_RING_MS)).toBe(false);
  });
});

describe("isRingingForViewer", () => {
  const nowMs = STARTED_AT + 5000;

  it("rings the person who was called while the call is unanswered", () => {
    expect(isRingingForViewer({ call: ring, viewerMemberId: CALLEE, nowMs })).toBe(true);
    expect(
      isRingingForViewer({ call: { ...ring, status: "live" }, viewerMemberId: CALLEE, nowMs }),
    ).toBe(true);
  });

  it("never rings the caller", () => {
    expect(isRingingForViewer({ call: ring, viewerMemberId: CALLER, nowMs })).toBe(false);
  });

  it("stops once the ring has an outcome, the call closed or the window passed", () => {
    expect(
      isRingingForViewer({
        call: { ...ring, ringOutcome: "answered" },
        viewerMemberId: CALLEE,
        nowMs,
      }),
    ).toBe(false);
    expect(
      isRingingForViewer({ call: { ...ring, status: "cancelled" }, viewerMemberId: CALLEE, nowMs }),
    ).toBe(false);
    expect(
      isRingingForViewer({
        call: ring,
        viewerMemberId: CALLEE,
        nowMs: STARTED_AT + DM_CALL_RING_MS,
      }),
    ).toBe(false);
  });

  it("does not ring for a planned call", () => {
    expect(
      isRingingForViewer({
        call: { ...ring, scheduledFor: STARTED_AT + 60_000 },
        viewerMemberId: CALLEE,
        nowMs,
      }),
    ).toBe(false);
  });
});

describe("isUnanswered", () => {
  it("shows no answer to the caller for a missed or declined ring", () => {
    expect(isUnanswered({ ...ring, ringOutcome: "missed" }, CALLER)).toBe(true);
    expect(isUnanswered({ ...ring, ringOutcome: "declined" }, CALLER)).toBe(true);
  });

  it("keeps the caller in the room until the ring has an outcome", () => {
    expect(isUnanswered(ring, CALLER)).toBe(false);
    expect(isUnanswered({ ...ring, ringOutcome: "answered" }, CALLER)).toBe(false);
  });

  it("never shows no answer to the person who was called", () => {
    expect(isUnanswered({ ...ring, ringOutcome: "missed" }, CALLEE)).toBe(false);
    expect(isUnanswered({ ...ring, ringOutcome: "declined" }, CALLEE)).toBe(false);
  });
});

describe("isRingingOut", () => {
  const options = { viewerMemberId: CALLER, partnerMemberId: CALLEE };

  it("tells the caller the call is ringing until their partner joins", () => {
    expect(isRingingOut({ call: { ...ring, participants: participants(false) }, ...options })).toBe(
      true,
    );
    expect(isRingingOut({ call: { ...ring, participants: participants(true) }, ...options })).toBe(
      false,
    );
  });

  it("is silent for the person who was called and for a closed or settled call", () => {
    expect(
      isRingingOut({
        call: { ...ring, participants: participants(false) },
        viewerMemberId: CALLEE,
        partnerMemberId: CALLER,
      }),
    ).toBe(false);
    expect(
      isRingingOut({
        call: { ...ring, status: "ended", participants: participants(false) },
        ...options,
      }),
    ).toBe(false);
    expect(
      isRingingOut({
        call: { ...ring, ringOutcome: "missed", participants: participants(false) },
        ...options,
      }),
    ).toBe(false);
  });
});

describe("isCallClosed", () => {
  it("treats ended and cancelled calls as closed", () => {
    expect(isCallClosed({ status: "ended" })).toBe(true);
    expect(isCallClosed({ status: "cancelled" })).toBe(true);
    expect(isCallClosed({ status: "live" })).toBe(false);
    expect(isCallClosed({ status: "scheduled" })).toBe(false);
  });
});
