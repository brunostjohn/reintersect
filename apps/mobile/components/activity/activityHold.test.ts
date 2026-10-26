/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityItemSource } from "./activityEntry";
import { holdActivityRow, NOTHING_HELD, withHeldRows } from "./activityHold";

const row = (id: string, lastEventAt: number, extra: Partial<ActivityItemSource> = {}) =>
  ({ id, lastEventAt, unread: true, ...extra }) as ActivityItemSource;

const ids = (rows: ReadonlyArray<ActivityItemSource>) => rows.map(({ id }) => id);

describe("withHeldRows", () => {
  it("leaves the loaded rows alone when nothing is held", () => {
    const loaded = [row("b", 2), row("a", 1)];

    expect(withHeldRows({ loaded, retained: [row("c", 3)], held: NOTHING_HELD })).toBe(loaded);
  });

  it("keeps a row opened under the Unread filter where it was", () => {
    const held = holdActivityRow(NOTHING_HELD, row("b", 20));
    const loaded = [row("c", 30), row("a", 10)];
    const retained = [row("b", 20, { unread: false })];

    expect(ids(withHeldRows({ loaded, retained, held }))).toEqual(["c", "b", "a"]);
  });

  it("holds the first placement even after new activity", () => {
    const held = holdActivityRow(holdActivityRow(NOTHING_HELD, row("b", 20)), row("b", 40));
    const loaded = [row("b", 40), row("c", 30), row("a", 10)];
    const retained = [row("b", 40)];

    expect(ids(withHeldRows({ loaded, retained, held }))).toEqual(["c", "b", "a"]);
  });

  it("drops a held row once it is deleted or snoozed", () => {
    const held = new Map([
      ["b", 20],
      ["d", 15],
      ["e", 12],
    ]);
    const retained = [
      row("b", 20, { deletedAt: 1 }),
      row("d", 15, { snoozedUntil: 99 }),
      row("e", 12, { snoozeUntilReply: true }),
    ];

    expect(ids(withHeldRows({ loaded: [row("a", 10)], retained, held }))).toEqual(["a"]);
  });
});
