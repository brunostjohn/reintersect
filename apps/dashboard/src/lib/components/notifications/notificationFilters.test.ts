import { NOTIFICATION_RELEVANCE_THRESHOLD } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  groupNotificationsByDay,
  leadingDayAt,
  leadingDaysAbove,
  leadingDaysBelow,
  notificationDayStart,
  notificationLeadsTheInbox,
  notificationMatchesFilters,
  notificationTouchesWork,
} from "./notificationFilters";

interface StateOverrides {
  readonly isRead?: boolean;
  readonly isArchived?: boolean;
  readonly touchesWork?: boolean;
}

const state = (overrides: StateOverrides) => ({
  id: "notification-1",
  isRead: false,
  isArchived: false,
  touchesWork: false,
  ...overrides,
});

describe("notificationTouchesWork", () => {
  it("accepts a score at the threshold", () => {
    expect(notificationTouchesWork(NOTIFICATION_RELEVANCE_THRESHOLD)).toBe(true);
  });

  it("accepts a score above the threshold", () => {
    expect(notificationTouchesWork(0.82)).toBe(true);
  });

  it("rejects a score below the threshold", () => {
    expect(notificationTouchesWork(NOTIFICATION_RELEVANCE_THRESHOLD - 0.01)).toBe(false);
  });

  it("rejects an unscored notification", () => {
    expect(notificationTouchesWork(null)).toBe(false);
    expect(notificationTouchesWork(undefined)).toBe(false);
  });
});

describe("notificationLeadsTheInbox", () => {
  it("leads while the notification is unread and touches the reader's work", () => {
    expect(notificationLeadsTheInbox(state({ touchesWork: true }))).toBe(true);
  });

  it("returns to the list once it is read", () => {
    expect(notificationLeadsTheInbox(state({ touchesWork: true, isRead: true }))).toBe(false);
  });

  it("never leads an unscored notification", () => {
    expect(notificationLeadsTheInbox(state({}))).toBe(false);
  });
});

const DAY = 86_400_000;
const NOON = new Date(2026, 8, 23, 12).getTime();

const dayRow = (id: string, createdAt: number) => ({ id, createdAt });
const dayOf = (row: { createdAt: number }) => notificationDayStart(row.createdAt);

const TODAY_NOON = dayRow("today-noon", NOON);
const TODAY_MORNING = dayRow("today-morning", NOON - 3 * 3_600_000);
const YESTERDAY = dayRow("yesterday", NOON - DAY);
const TWO_DAYS_AGO = dayRow("two-days-ago", NOON - 2 * DAY);

describe("groupNotificationsByDay", () => {
  it("keeps one group per day in the order the rows arrive", () => {
    const groups = groupNotificationsByDay([TODAY_NOON, TODAY_MORNING, YESTERDAY], dayOf);

    expect(groups).toStrictEqual([
      { day: dayOf(TODAY_NOON), rows: [TODAY_NOON, TODAY_MORNING] },
      { day: dayOf(YESTERDAY), rows: [YESTERDAY] },
    ]);
  });

  it("returns nothing for an empty run", () => {
    expect(groupNotificationsByDay([], dayOf)).toStrictEqual([]);
  });
});

describe("leadingDaysAbove", () => {
  const groups = groupNotificationsByDay([TODAY_NOON, YESTERDAY], dayOf);

  it("opens the list with every leading day newer than the first row", () => {
    const above = leadingDaysAbove(groups, dayOf(TWO_DAYS_AGO), undefined);

    expect(above.map((group) => group.rows)).toStrictEqual([[TODAY_NOON], [YESTERDAY]]);
  });

  it("fills a day the ordinary rows skip over", () => {
    const above = leadingDaysAbove(groups, dayOf(TWO_DAYS_AGO), dayOf(TODAY_NOON));

    expect(above.map((group) => group.rows)).toStrictEqual([[YESTERDAY]]);
  });

  it("adds nothing between two rows of the same day", () => {
    expect(leadingDaysAbove(groups, dayOf(TODAY_MORNING), dayOf(TODAY_NOON))).toStrictEqual([]);
  });

  it("stays quiet while the rows above are unknown", () => {
    expect(leadingDaysAbove(groups, dayOf(TWO_DAYS_AGO), null)).toStrictEqual([]);
  });
});

describe("leadingDayAt", () => {
  const groups = groupNotificationsByDay([TODAY_NOON, YESTERDAY], dayOf);

  it("hands the day's leading rows to the first ordinary row of that day", () => {
    expect(leadingDayAt(groups, dayOf(TODAY_MORNING), undefined)?.rows).toStrictEqual([TODAY_NOON]);
  });

  it("hands nothing to a later row of the same day", () => {
    expect(leadingDayAt(groups, dayOf(TODAY_MORNING), dayOf(TODAY_NOON))).toBeUndefined();
  });

  it("hands nothing to a day without leading rows", () => {
    expect(leadingDayAt(groups, dayOf(TWO_DAYS_AGO), dayOf(YESTERDAY))).toBeUndefined();
  });

  it("stays quiet while the rows above are unknown", () => {
    expect(leadingDayAt(groups, dayOf(TODAY_MORNING), null)).toBeUndefined();
  });
});

describe("leadingDaysBelow", () => {
  const groups = groupNotificationsByDay([TODAY_NOON, TWO_DAYS_AGO], dayOf);

  it("closes the list with every leading day older than the last row", () => {
    const below = leadingDaysBelow(groups, dayOf(YESTERDAY), undefined);

    expect(below.map((group) => group.rows)).toStrictEqual([[TWO_DAYS_AGO]]);
  });

  it("adds nothing while more rows follow", () => {
    expect(leadingDaysBelow(groups, dayOf(YESTERDAY), dayOf(TWO_DAYS_AGO))).toStrictEqual([]);
  });

  it("stays quiet while the rows below are unknown", () => {
    expect(leadingDaysBelow(groups, dayOf(YESTERDAY), null)).toStrictEqual([]);
  });
});

describe("notificationMatchesFilters", () => {
  it("keeps an unarchived notification in the default view", () => {
    expect(notificationMatchesFilters(state({}), { archived: false, unread: false })).toBe(true);
  });

  it("drops an archived notification from the default view", () => {
    expect(
      notificationMatchesFilters(state({ isArchived: true }), { archived: false, unread: false }),
    ).toBe(false);
  });

  it("drops a read notification from the unread view", () => {
    expect(
      notificationMatchesFilters(state({ isRead: true }), { archived: false, unread: true }),
    ).toBe(false);
  });
});
