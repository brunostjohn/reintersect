/// <reference types="jest" />

import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
import { freshRing, isLiveCallPath, isRingTracked, MISSED_SHOWN_MS, ringPhase } from "./ringPhase";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/dmCall"),
);

const STARTED_AT = 1_800_000_000_000;

const RING_ENDS_AT = STARTED_AT + DM_CALL_RING_MS;

const NOTHING_SETTLED: ReadonlySet<string> = new Set();

const latched = { callId: "call-1", createdAt: STARTED_AT };

const ringing = { ringOutcome: null, status: "scheduled" } as const;

const base = {
  latched,
  call: ringing,
  settled: NOTHING_SETTLED,
  joiningId: null,
  pathname: "/",
  nowMs: STARTED_AT + 1000,
};

describe("freshRing", () => {
  const rows = [
    { id: "call-2", createdAt: STARTED_AT + 2000 },
    { id: "call-1", createdAt: STARTED_AT },
  ];

  it("picks the newest ring inside the 45 second window", () => {
    expect(freshRing({ rows, settled: NOTHING_SETTLED, nowMs: STARTED_AT + 3000 })?.id).toBe(
      "call-2",
    );
  });

  it("skips rings the viewer already settled", () => {
    expect(freshRing({ rows, settled: new Set(["call-2"]), nowMs: STARTED_AT + 3000 })?.id).toBe(
      "call-1",
    );
  });

  it("finds nothing once every ring is older than the window", () => {
    expect(
      freshRing({ rows, settled: NOTHING_SETTLED, nowMs: STARTED_AT + 2000 + DM_CALL_RING_MS }),
    ).toBeUndefined();
  });
});

describe("ringPhase", () => {
  it("shows nothing without a latched ring or once it is settled", () => {
    expect(ringPhase({ ...base, latched: null })).toBeNull();
    expect(ringPhase({ ...base, settled: new Set(["call-1"]) })).toBeNull();
  });

  it("rings until the window closes, even before the call row has loaded", () => {
    expect(ringPhase(base)).toBe("ringing");
    expect(ringPhase({ ...base, call: undefined })).toBe("ringing");
    expect(ringPhase({ ...base, nowMs: RING_ENDS_AT - 1 })).toBe("ringing");
    expect(ringPhase({ ...base, call: undefined, nowMs: RING_ENDS_AT })).toBeNull();
  });

  it("hides while the viewer is already on that call's screen", () => {
    expect(ringPhase({ ...base, pathname: "/person/member-ada/call/call-1" })).toBeNull();
    expect(ringPhase({ ...base, pathname: "/person/member-ada/call/call-9" })).toBe("ringing");
  });

  it("shows joining after the viewer taps Join", () => {
    expect(ringPhase({ ...base, joiningId: "call-1" })).toBe("joining");
    expect(ringPhase({ ...base, joiningId: "call-9" })).toBe("ringing");
  });

  it("shows the missed state for 8 seconds after the ring window", () => {
    expect(ringPhase({ ...base, nowMs: RING_ENDS_AT })).toBe("missed");
    expect(ringPhase({ ...base, nowMs: RING_ENDS_AT + MISSED_SHOWN_MS - 1 })).toBe("missed");
    expect(ringPhase({ ...base, nowMs: RING_ENDS_AT + MISSED_SHOWN_MS })).toBeNull();
  });

  it("turns missed as soon as the server or the caller gives up", () => {
    expect(ringPhase({ ...base, call: { ...ringing, ringOutcome: "missed" } })).toBe("missed");
    expect(ringPhase({ ...base, call: { ...ringing, status: "cancelled" } })).toBe("missed");
    expect(ringPhase({ ...base, call: { ...ringing, status: "ended" } })).toBe("missed");
    expect(
      ringPhase({
        ...base,
        call: { ...ringing, ringOutcome: "missed" },
        nowMs: RING_ENDS_AT + MISSED_SHOWN_MS,
      }),
    ).toBeNull();
  });

  it("closes without a missed state once the ring was answered or declined", () => {
    expect(ringPhase({ ...base, call: { ...ringing, ringOutcome: "answered" } })).toBeNull();
    expect(ringPhase({ ...base, call: { ...ringing, ringOutcome: "declined" } })).toBeNull();
  });
});

describe("isRingTracked", () => {
  it("keeps the clock running through the ring and missed windows only", () => {
    expect(isRingTracked({ latched, settled: NOTHING_SETTLED, nowMs: STARTED_AT })).toBe(true);
    expect(
      isRingTracked({
        latched,
        settled: NOTHING_SETTLED,
        nowMs: RING_ENDS_AT + MISSED_SHOWN_MS - 1,
      }),
    ).toBe(true);
    expect(
      isRingTracked({ latched, settled: NOTHING_SETTLED, nowMs: RING_ENDS_AT + MISSED_SHOWN_MS }),
    ).toBe(false);
  });

  it("stops for a settled ring or when nothing is latched", () => {
    expect(isRingTracked({ latched, settled: new Set(["call-1"]), nowMs: STARTED_AT })).toBe(false);
    expect(isRingTracked({ latched: null, settled: NOTHING_SETTLED, nowMs: STARTED_AT })).toBe(
      false,
    );
  });
});

describe("isLiveCallPath", () => {
  it("matches the circle and 1:1 live call screens", () => {
    expect(isLiveCallPath("/call/call-1/live")).toBe(true);
    expect(isLiveCallPath("/person/member-ada/call/call-1")).toBe(true);
  });

  it("leaves recaps, scheduling and chats audible", () => {
    expect(isLiveCallPath("/person/member-ada/call/call-1/summary")).toBe(false);
    expect(isLiveCallPath("/call/call-1/summary")).toBe(false);
    expect(isLiveCallPath("/call/schedule")).toBe(false);
    expect(isLiveCallPath("/person/member-ada")).toBe(false);
  });
});
