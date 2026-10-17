/// <reference types="jest" />

import type { ChatLanding, ChatRowEntry } from "@/hooks/chat/types";
import { Option } from "effect";
import {
  chatItemType,
  indexOfKey,
  initialScrollOf,
  landingStep,
  nextPlacement,
  placementKey,
  sameVisibleRange,
  visibleRangeOf,
} from "./chatListItems";

const CLEARANCE = 148;

const keyLanding = (id: number, key: string, generation = 1): ChatLanding => ({
  id,
  generation,
  target: { kind: "key", key, source: "unread" },
  animated: false,
  veiled: true,
});

const endLanding = (id: number, generation = 1): ChatLanding => ({
  id,
  generation,
  target: { kind: "end" },
  animated: false,
  veiled: true,
});

const entry = (key: string): ChatRowEntry<{ kind: string }> => ({
  kind: "row",
  key,
  row: { kind: "message" },
  previous: undefined,
  next: undefined,
  isFirstUnread: false,
});

const KEYS = ["m1", "m2", "m3"];

const indexOf = (key: string) => KEYS.indexOf(key);

const shiftedBy = (shift: number) => (key: string) => {
  const index = KEYS.indexOf(key);
  return index < 0 ? index : index + shift;
};

const placeOptions = (generation: number, landing: ChatLanding | null) => ({
  generation,
  landing,
  clearance: CLEARANCE,
  ready: false,
  indexOf,
  empty: false,
});

const firstPlacement = (generation: number, landing: ChatLanding | null) =>
  nextPlacement(null, placeOptions(generation, landing));

describe("list items", () => {
  it("types rows by their kind and finds rows by key", () => {
    const entries = [entry("a"), entry("b")];

    expect(chatItemType(entry("a"), ({ kind }) => kind)).toBe("row:message");
    expect(chatItemType(entry("a"), undefined)).toBe("row:row");
    expect(indexOfKey(entries, "b")).toBe(1);
    expect(indexOfKey(entries, "z")).toBe(-1);
  });

  it("reports the keys of the first and last visible rows once the list has laid out", () => {
    const data = [entry("a"), entry("b"), entry("c")];

    expect(visibleRangeOf({ data, start: 0, end: 2 })).toEqual(
      Option.some({ firstKey: "a", lastKey: "c" }),
    );
    expect(Option.isNone(visibleRangeOf({ data, start: -1, end: -1 }))).toBe(true);
    expect(Option.isNone(visibleRangeOf({ data, start: 1, end: 5 }))).toBe(true);
  });

  it("recognises a visible range it already reported", () => {
    const range = { firstKey: "a", lastKey: "c" };

    expect(sameVisibleRange(null, range)).toBe(false);
    expect(sameVisibleRange({ ...range }, range)).toBe(true);
    expect(sameVisibleRange({ ...range, lastKey: "d" }, range)).toBe(false);
  });
});

describe("placements", () => {
  it("places a generation on its own landing's row, or at the end", () => {
    expect(firstPlacement(1, keyLanding(3, "m2"))).toEqual({
      generation: 1,
      revision: 0,
      landingId: 3,
      key: "m2",
      clearance: CLEARANCE,
      index: 1,
    });
    expect(firstPlacement(1, endLanding(4))).toEqual({
      generation: 1,
      revision: 0,
      landingId: 4,
      key: null,
      clearance: CLEARANCE,
      index: -1,
    });
    expect(firstPlacement(2, null)).toMatchObject({ landingId: null, key: null, index: -1 });
  });

  it("ignores a landing that belongs to another generation", () => {
    expect(firstPlacement(2, keyLanding(3, "m1", 1))).toMatchObject({ landingId: null, key: null });
  });

  it("keeps a placed generation's placement once the list is ready", () => {
    const placement = firstPlacement(1, keyLanding(3, "m1"));
    const ready = { ...placeOptions(1, keyLanding(5, "m2")), ready: true };

    expect(nextPlacement(placement, { ...ready, landing: null, clearance: 0 })).toBe(placement);
    expect(nextPlacement(placement, ready)).toBe(placement);
    expect(nextPlacement(placement, { ...ready, indexOf: shiftedBy(2) })).toBe(placement);
  });

  it("captures the landing row's index once the generation first has rows", () => {
    const empty = nextPlacement(null, { ...placeOptions(1, keyLanding(3, "m3")), empty: true });

    expect(empty).toMatchObject({ index: null, revision: 0 });
    expect(nextPlacement(empty, placeOptions(1, keyLanding(3, "m3")))).toMatchObject({
      index: 2,
      revision: 0,
    });
  });

  it("places again under a new key while hidden when the clearance or the row's index moves", () => {
    const placement = firstPlacement(1, keyLanding(3, "m2"));
    const settledInset = nextPlacement(placement, {
      ...placeOptions(1, keyLanding(3, "m2")),
      clearance: CLEARANCE + 12,
    });
    const slid = nextPlacement(placement, {
      ...placeOptions(1, keyLanding(3, "m2")),
      indexOf: shiftedBy(4),
    });

    expect(settledInset).toMatchObject({ revision: 1, clearance: CLEARANCE + 12, index: 1 });
    expect(placementKey(settledInset)).not.toBe(placementKey(placement));
    expect(slid).toMatchObject({ revision: 1, index: 5 });
  });

  it("places again on a veiled landing that replaced the opening one", () => {
    const placement = firstPlacement(1, keyLanding(3, "m3"));

    expect(nextPlacement(placement, placeOptions(1, keyLanding(7, "m1")))).toMatchObject({
      revision: 1,
      landingId: 7,
      key: "m1",
      index: 0,
    });
  });

  it("leaves an unveiled or finished landing to the imperative move", () => {
    const placement = firstPlacement(1, keyLanding(3, "m3"));
    const unveiled = { ...keyLanding(7, "m1"), veiled: false };

    expect(nextPlacement(placement, placeOptions(1, unveiled))).toBe(placement);
    expect(nextPlacement(placement, { ...placeOptions(1, null), clearance: 0 })).toBe(placement);
  });

  it("places a new generation from its own landing", () => {
    expect(
      nextPlacement(firstPlacement(1, endLanding(3)), placeOptions(2, keyLanding(5, "m2", 2))),
    ).toEqual({
      generation: 2,
      revision: 0,
      landingId: 5,
      key: "m2",
      clearance: CLEARANCE,
      index: 1,
    });
  });

  it("starts at the placed row below the clearance, or at the end", () => {
    expect(initialScrollOf(firstPlacement(1, keyLanding(3, "m2")))).toEqual({
      initialScrollAtEnd: false,
      initialScrollIndex: { index: 1, viewOffset: CLEARANCE, viewPosition: 0 },
    });
    expect(initialScrollOf(firstPlacement(1, endLanding(3)))).toEqual({
      initialScrollAtEnd: true,
    });
    expect(initialScrollOf(firstPlacement(1, keyLanding(3, "gone")))).toEqual({
      initialScrollAtEnd: true,
    });
    expect(initialScrollOf(null)).toEqual({ initialScrollAtEnd: true });
  });
});

describe("landingStep", () => {
  const placed = firstPlacement(2, keyLanding(5, "m2", 2));
  const ready = { ready: true, placement: placed, clearance: CLEARANCE, index: 1, present: true };

  it("waits for the list's placement cycle", () => {
    expect(landingStep({ ...ready, landing: keyLanding(5, "m2", 2), ready: false })).toBe("wait");
    expect(landingStep({ ...ready, landing: keyLanding(5, "m2", 2), placement: null })).toBe(
      "wait",
    );
  });

  it("finishes the landing the list placed itself", () => {
    expect(landingStep({ ...ready, landing: keyLanding(5, "m2", 2) })).toBe("placed");
  });

  it("moves again when the header clearance changed while the list placed the row", () => {
    expect(
      landingStep({ ...ready, landing: keyLanding(5, "m2", 2), clearance: CLEARANCE + 12 }),
    ).toBe("move");
    expect(
      landingStep({
        ...ready,
        placement: firstPlacement(2, endLanding(7, 2)),
        landing: endLanding(7, 2),
        clearance: CLEARANCE + 12,
      }),
    ).toBe("placed");
  });

  it("moves again when rows above the target shifted its index while the list placed it", () => {
    expect(landingStep({ ...ready, landing: keyLanding(5, "m2", 2), index: 3 })).toBe("move");
  });

  it("scrolls in place for a later landing in a placed generation", () => {
    expect(landingStep({ ...ready, landing: keyLanding(8, "m9", 2) })).toBe("move");
    expect(landingStep({ ...ready, landing: endLanding(9, 2) })).toBe("move");
  });

  it("finishes at once when there is nothing to land on", () => {
    expect(
      landingStep({
        ...ready,
        landing: keyLanding(5, "m2", 2),
        ready: false,
        present: false,
      }),
    ).toBe("placed");
  });
});
