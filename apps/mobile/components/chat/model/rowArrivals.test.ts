/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ArrivalScan } from "./rowArrivals";
import { Option } from "effect";
import {
  ARRIVAL_ANIMATE_MAX,
  ARRIVAL_FRESH_MS,
  animatedArrivals,
  arrivalBaseline,
  arrivalMotion,
  detectArrivals,
  rememberArrivals,
  rememberSentHere,
  SENT_HERE_MEMORY,
  sticksToEnd,
  unseenArrivals,
} from "./rowArrivals";

const scan = (keys: ReadonlyArray<string>, overrides: Partial<ArrivalScan> = {}): ArrivalScan => ({
  generation: 1,
  keys,
  startProven: false,
  endProven: true,
  settled: true,
  ...overrides,
});

const own = (key: string) => key.startsWith("me");

const detect = (before: ArrivalScan, after: ArrivalScan) =>
  detectArrivals({ baseline: arrivalBaseline(before), scan: after, isOwn: own });

describe("detectArrivals", () => {
  it("finds rows appended to a live end and marks the ones this device sent", () => {
    expect(detect(scan(["a", "b"]), scan(["a", "b", "me1", "c"]))).toStrictEqual([
      { key: "me1", kind: "own" },
      { key: "c", kind: "other" },
    ]);
  });

  it("ignores history pages loaded above the window", () => {
    expect(detect(scan(["c", "d"]), scan(["a", "b", "c", "d"]))).toStrictEqual([]);
  });

  it("ignores newer pages loading while the window has not reached the end", () => {
    expect(
      detect(scan(["a", "b"], { endProven: false }), scan(["a", "b", "c", "d"])),
    ).toStrictEqual([]);
  });

  it("never animates the first paint, a new generation or an unsettled window", () => {
    expect(detectArrivals({ baseline: null, scan: scan(["a"]), isOwn: own })).toStrictEqual([]);
    expect(detect(scan(["a"]), scan(["a", "b"], { generation: 2 }))).toStrictEqual([]);
    expect(detect(scan(["a"]), scan(["a", "b"], { settled: false }))).toStrictEqual([]);
  });

  it("animates the first message in a chat that was proven empty", () => {
    expect(
      detect(scan([], { startProven: true }), scan(["me1"], { startProven: true })),
    ).toStrictEqual([{ key: "me1", kind: "own" }]);
  });

  it("keeps a row whose server copy replaced the optimistic one as the same row", () => {
    expect(detect(scan(["a", "me1"]), scan(["a", "me1"]))).toStrictEqual([]);
  });

  it("ignores rows a history page fills in between rows that were already shown", () => {
    expect(detect(scan(["a", "b", "e", "f"]), scan(["a", "b", "c", "d", "e", "f"]))).toStrictEqual(
      [],
    );
  });

  it("counts a row the server places before the viewer's own pending send", () => {
    expect(detect(scan(["a", "b", "me1"]), scan(["a", "b", "c", "me1"]))).toStrictEqual([
      { key: "c", kind: "other" },
    ]);
  });
});

describe("arrival motion", () => {
  const arrivals = [
    { key: "me1", kind: "own" as const },
    { key: "c", kind: "other" as const },
  ];

  it("animates everything at the bottom and only the viewer's own send when scrolled away", () => {
    expect(animatedArrivals({ arrivals, away: false })).toStrictEqual(arrivals);
    expect(animatedArrivals({ arrivals, away: true })).toStrictEqual([arrivals[0]]);
  });

  it("does not animate a burst, such as a catch-up after reconnecting", () => {
    const burst = Array.from({ length: ARRIVAL_ANIMATE_MAX + 1 }, (_, index) => ({
      key: `k${index}`,
      kind: "other" as const,
    }));

    expect(animatedArrivals({ arrivals: burst, away: false })).toStrictEqual([]);
  });

  it("counts other people's messages that arrive while the viewer is scrolled up", () => {
    expect(unseenArrivals({ arrivals, away: true })).toBe(1);
    expect(unseenArrivals({ arrivals, away: false })).toBe(0);
  });

  it("plays a remembered arrival only while it is fresh", () => {
    const arrived = rememberArrivals({ arrived: new Map(), arrivals: [arrivals[0]], at: 1000 });

    expect(arrivalMotion({ key: "me1", pending: [], arrived, now: 1000 })).toStrictEqual(
      Option.some({ kind: "own", playing: true }),
    );
    expect(
      arrivalMotion({ key: "me1", pending: [], arrived, now: 1000 + ARRIVAL_FRESH_MS }),
    ).toStrictEqual(Option.some({ kind: "own", playing: false }));
    expect(Option.isNone(arrivalMotion({ key: "x", pending: [], arrived, now: 1000 }))).toBe(true);
  });

  it("plays a row that arrives in this render before it is remembered", () => {
    expect(
      arrivalMotion({ key: "c", pending: arrivals, arrived: new Map(), now: 0 }),
    ).toStrictEqual(Option.some({ kind: "other", playing: true }));
  });
});

describe("sticking to the end for an own send", () => {
  const ownArrival = [{ key: "me1", kind: "own" as const }];

  it("sticks only the list whose composer sent the message", () => {
    expect(sticksToEnd({ arrivals: ownArrival, sentHere: new Set(["me1"]) })).toBe(true);
    expect(sticksToEnd({ arrivals: ownArrival, sentHere: new Set() })).toBe(false);
  });

  it("never sticks for someone else's message, even with the same key noted", () => {
    expect(
      sticksToEnd({ arrivals: [{ key: "me1", kind: "other" }], sentHere: new Set(["me1"]) }),
    ).toBe(false);
  });

  it("remembers the most recent sends from this list only", () => {
    const none: ReadonlySet<string> = new Set();
    const sent = Array.from({ length: SENT_HERE_MEMORY + 5 }, (_, index) => `m${index}`).reduce(
      (memory, key) => rememberSentHere({ sent: memory, key }),
      none,
    );

    expect(sent.size).toBe(SENT_HERE_MEMORY);
    expect(sent.has(`m${SENT_HERE_MEMORY + 4}`)).toBe(true);
    expect(sent.has("m0")).toBe(false);
  });
});
