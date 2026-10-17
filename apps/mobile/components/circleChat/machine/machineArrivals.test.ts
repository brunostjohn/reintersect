/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { MATERIALISE_SPREAD_MS, MATERIALISE_STEP_MS } from "@/components/chat/model/chatArrival";
import {
  arrivalStarts,
  arrivedKeys,
  chipSnapshot,
  createArrivalLedger,
  hintSnapshot,
} from "./machineArrivals";
import { AGREED, fixtureMessage, PROACTIVE, WAITING } from "./machineFixtures";

const PLAY_MS = 1000;

const unfiled = [
  fixtureMessage({ id: "m1" }),
  fixtureMessage({ id: "m2" }),
  fixtureMessage({ id: "m3", conversation: WAITING }),
];

const filed = [
  fixtureMessage({ id: "m1", conversation: AGREED }),
  fixtureMessage({ id: "m2", conversation: AGREED }),
  fixtureMessage({ id: "m3", conversation: AGREED }),
  fixtureMessage({ id: "m4", conversation: AGREED }),
];

describe("arrivedKeys", () => {
  it("picks the messages that gained a chip while on screen, in list order", () => {
    expect(arrivedKeys(chipSnapshot(unfiled), chipSnapshot(filed))).toStrictEqual(["m1", "m2"]);
  });

  it("ignores notes, and messages loaded with their chip or hint already in place", () => {
    const withNote = [...unfiled, fixtureMessage({ id: "n1", proactive: PROACTIVE })];

    expect(chipSnapshot(withNote).has("n1")).toBe(false);
    expect(
      arrivedKeys(
        hintSnapshot(unfiled),
        hintSnapshot([fixtureMessage({ id: "m9", hinted: true })]),
      ),
    ).toStrictEqual([]);
    expect(
      arrivedKeys(
        hintSnapshot(unfiled),
        hintSnapshot([fixtureMessage({ id: "m1", hinted: true })]),
      ),
    ).toStrictEqual(["m1"]);
  });
});

describe("arrivalStarts", () => {
  it("lands chips like piano keys, 120ms apart", () => {
    expect(arrivalStarts({ keys: ["a", "b", "c"], now: 0, stagger: true })).toStrictEqual([
      ["a", 0],
      ["b", MATERIALISE_STEP_MS],
      ["c", 2 * MATERIALISE_STEP_MS],
    ]);
  });

  it("squeezes a big batch into the spread and starts everything at once without stagger", () => {
    const keys = Array.from({ length: 13 }, (_, index) => `k${index}`);

    expect(arrivalStarts({ keys, now: 0, stagger: true }).at(-1)).toStrictEqual([
      "k12",
      MATERIALISE_SPREAD_MS,
    ]);
    expect(arrivalStarts({ keys: ["a", "b"], now: 5, stagger: false })).toStrictEqual([
      ["a", 5],
      ["b", 5],
    ]);
  });
});

describe("createArrivalLedger", () => {
  it("never animates what was there on first paint", () => {
    const ledger = createArrivalLedger({ stagger: true, playMs: PLAY_MS });
    ledger.observe(chipSnapshot(filed), 0);

    expect(ledger.claim("m1", 0)).toBeNull();
  });

  it("hands each arrival out once, while it is still playing", () => {
    const ledger = createArrivalLedger({ stagger: true, playMs: PLAY_MS });
    ledger.observe(chipSnapshot(unfiled), 0);
    ledger.observe(chipSnapshot(filed), 100);

    expect(ledger.pending("m2", 150)).toBe(100 + MATERIALISE_STEP_MS);
    expect(ledger.claim("m2", 150)).toBe(100 + MATERIALISE_STEP_MS);
    expect(ledger.claim("m2", 150)).toBeNull();
    expect(ledger.claim("m1", 100 + PLAY_MS + 1)).toBeNull();
  });

  it("forgets stale arrivals on the next update", () => {
    const ledger = createArrivalLedger({ stagger: false, playMs: PLAY_MS });
    ledger.observe(chipSnapshot(unfiled), 0);
    ledger.observe(chipSnapshot(filed), 0);
    ledger.observe(chipSnapshot(filed), 2 * PLAY_MS);

    expect(ledger.pending("m1", 0)).toBeNull();
  });
});
