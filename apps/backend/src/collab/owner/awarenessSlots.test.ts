import type { MirrorSlot } from "./awarenessTypes";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import { REMOVED_AWARENESS_JSON } from "./awarenessCodec";
import { diffSlots } from "./awarenessSlots";
import { DesiredState } from "./awarenessTypes";

const SENT: MirrorSlot = { clock: 3, json: "a", sentAt: 0 };

const unseen = () => Option.none<number>();

const seenAt = (clock: number) => () => Option.some(clock);

const slotsOf = (...entries: ReadonlyArray<readonly [number, MirrorSlot]>) =>
  HashMap.fromIterable(entries);

const desiredOf = (...entries: ReadonlyArray<readonly [number, DesiredState]>) =>
  HashMap.fromIterable(entries);

const plainSlots = (slots: HashMap.HashMap<number, MirrorSlot>) => Array.fromIterable(slots);

describe("diffSlots", () => {
  it("sends a new state with a clock past both the room's clock and the wall clock", () => {
    const desired = desiredOf([5, DesiredState.Write({ json: "a" })]);
    const early = diffSlots({ slots: HashMap.empty(), desired, seenClock: seenAt(7), now: 0 });
    const late = diffSlots({ slots: HashMap.empty(), desired, seenClock: seenAt(7), now: 1000 });

    expect(early.entries).toEqual([{ clientId: 5, clock: 8, json: "a" }]);
    expect(plainSlots(early.slots)).toEqual([[5, { clock: 8, json: "a", sentAt: 0 }]]);
    expect(late.entries).toEqual([{ clientId: 5, clock: 1000, json: "a" }]);
  });

  it("leaves an unchanged state alone until it's due, then refreshes it with a newer clock", () => {
    const options = {
      slots: slotsOf([5, SENT]),
      desired: desiredOf([5, DesiredState.Write({ json: "a" })]),
      seenClock: seenAt(3),
    };
    const quiet = diffSlots({ ...options, now: 14_999 });
    const due = diffSlots({ ...options, now: 15_000 });

    expect(quiet.entries).toEqual([]);
    expect(plainSlots(quiet.slots)).toEqual([[5, SENT]]);
    expect(due.entries).toEqual([{ clientId: 5, clock: 15_000, json: "a" }]);
    expect(plainSlots(due.slots)).toEqual([[5, { clock: 15_000, json: "a", sentAt: 15_000 }]]);
  });

  it("sends a changed state at once", () => {
    const { entries } = diffSlots({
      slots: slotsOf([5, SENT]),
      desired: desiredOf([5, DesiredState.Write({ json: "b" })]),
      seenClock: seenAt(20),
      now: 10,
    });

    expect(entries).toEqual([{ clientId: 5, clock: 21, json: "b" }]);
  });

  it("re-sends a kept state unchanged when it's due and never invents one", () => {
    const desired = desiredOf([5, DesiredState.Keep()], [6, DesiredState.Keep()]);
    const quiet = diffSlots({ slots: slotsOf([5, SENT]), desired, seenClock: unseen, now: 1000 });
    const due = diffSlots({ slots: slotsOf([5, SENT]), desired, seenClock: unseen, now: 15_000 });

    expect(quiet.entries).toEqual([]);
    expect(due.entries).toEqual([{ clientId: 5, clock: 15_000, json: "a" }]);
    expect(plainSlots(due.slots)).toEqual([[5, { clock: 15_000, json: "a", sentAt: 15_000 }]]);
  });

  it("removes a state nobody wants any more", () => {
    const { entries, slots } = diffSlots({
      slots: slotsOf([5, SENT]),
      desired: HashMap.empty(),
      seenClock: unseen,
      now: 0,
    });

    expect(entries).toEqual([{ clientId: 5, clock: 4, json: REMOVED_AWARENESS_JSON }]);
    expect(HashMap.size(slots)).toBe(0);
  });
});
