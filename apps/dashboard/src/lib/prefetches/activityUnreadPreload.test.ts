import { describe, expect, it } from "vitest";
import { ACTIVITY_UNREAD_PRELOAD_COUNT, unreadPreloadRows } from "./activityUnreadPreload";

const row = (id: string, unread: boolean) => ({ id, unread });

describe("unreadPreloadRows", () => {
  it("takes the first 8 unread rows in list order and skips read ones", () => {
    const rows = Array.from({ length: 16 }, (_, index) => row(`item-${index}`, index % 4 !== 1));

    const picked = unreadPreloadRows(rows);

    expect(rows.filter(({ unread }) => unread)).toHaveLength(12);
    expect(picked).toHaveLength(ACTIVITY_UNREAD_PRELOAD_COUNT);
    expect(picked.every(({ unread }) => unread)).toBe(true);
    expect(picked.map(({ id }) => id)).toEqual([
      "item-0",
      "item-2",
      "item-3",
      "item-4",
      "item-6",
      "item-7",
      "item-8",
      "item-10",
    ]);
  });

  it("preloads every unread row when fewer than 8 are unread", () => {
    expect(unreadPreloadRows([row("a", false), row("b", true), row("c", true)])).toEqual([
      row("b", true),
      row("c", true),
    ]);
  });
});
