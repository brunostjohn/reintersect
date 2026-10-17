/// <reference types="jest" />

import type { DmPositionRow } from "./dmUnreadRange";
import { findFirstUnreadKey } from "@/hooks/chat/chatUnread";
import { firstUnreadMessageId } from "@/hooks/dm/dmUnread";
import {
  captureOpeningRead,
  dmPosition,
  dmUnreadRange,
  isOpeningRangeSettled,
  openingUnreadRange,
} from "./dmUnreadRange";

const PARTNER = "member-kai";
const VIEWER = "member-theo";
const PAGE_SIZE = 100;

const message = (index: number, fromMemberId = PARTNER): DmPositionRow => ({
  id: `dm-${index}`,
  createdAt: 1_760_000_000_000 + index * 1000,
  fromMemberId,
});

const thread = [message(1, VIEWER), message(2), message(3, VIEWER), message(4), message(5)];

const isOwn = ({ fromMemberId }: DmPositionRow) => fromMemberId !== PARTNER;
const keyOf = ({ id }: DmPositionRow) => id;

describe("dmPosition", () => {
  it("orders by time, then id, across whole and fractional milliseconds", () => {
    const positions = [
      dmPosition({ id: "b", createdAt: 999 }),
      dmPosition({ id: "a", createdAt: 1000 }),
      dmPosition({ id: "b", createdAt: 1000 }),
      dmPosition({ id: "a", createdAt: 1000.25 }),
      dmPosition({ id: "a", createdAt: 1_760_000_000_000 }),
    ];

    expect([...positions].sort()).toStrictEqual(positions);
  });
});

describe("dmUnreadRange", () => {
  it("starts after the last read message and ends at the newest", () => {
    expect(
      dmUnreadRange({ rows: thread, unread: 2, partnerId: PARTNER, startProven: false }),
    ).toStrictEqual({ after: dmPosition(thread[2]), through: dmPosition(thread[4]) });
  });

  it("has no range when the counted message isn't from the partner", () => {
    expect(
      dmUnreadRange({ rows: thread, unread: 3, partnerId: PARTNER, startProven: false }),
    ).toBeNull();
  });

  it("has no range when the unread run reaches past the loaded page", () => {
    expect(
      dmUnreadRange({ rows: thread.slice(3), unread: 3, partnerId: PARTNER, startProven: false }),
    ).toBeNull();
  });

  it("opens from the start when the whole thread is unread and loaded", () => {
    const rows = thread.slice(3);

    expect(dmUnreadRange({ rows, unread: 3, partnerId: PARTNER, startProven: true })).toStrictEqual(
      { after: "", through: dmPosition(thread[4]) },
    );
  });

  it.each([1, 2, 4, 5])("lands where the count-based divider sits for %i unread", (unread) => {
    const older = [message(-2, VIEWER), message(-1)];
    const range = dmUnreadRange({ rows: thread, unread, partnerId: PARTNER, startProven: true });
    const window = [...older, ...thread, message(6)];

    expect(findFirstUnreadKey({ rows: window, range, positionOf: dmPosition, isOwn, keyOf })).toBe(
      firstUnreadMessageId({ rows: thread, unread, partnerId: PARTNER }),
    );
  });
});

describe("openingUnreadRange", () => {
  const newestFirst = [...thread].reverse();
  const read = { unread: 2, lastReadMessageId: null };
  const base = { read, newestFirst, pageSize: PAGE_SIZE, partnerId: PARTNER };

  it("waits until the conversation is known", () => {
    expect(openingUnreadRange({ ...base, read: undefined, seed: "complete" })).toBeUndefined();
  });

  it("needs no rows when nothing is unread", () => {
    expect(
      openingUnreadRange({ ...base, read: { ...read, unread: 0 }, seed: "unknown" }),
    ).toBeNull();
  });

  it("places the divider from cached rows that already cover the unread run", () => {
    expect(openingUnreadRange({ ...base, seed: "unknown" })).toStrictEqual({
      after: dmPosition(thread[2]),
      through: dmPosition(thread[4]),
    });
  });

  it("waits on cached rows that cannot place the divider yet", () => {
    expect(
      openingUnreadRange({ ...base, newestFirst: newestFirst.slice(0, 1), seed: "unknown" }),
    ).toBeUndefined();
  });

  it("anchors on the cached last read message", () => {
    expect(
      openingUnreadRange({
        ...base,
        read: { unread: 9, lastReadMessageId: thread[1]?.id ?? null },
        seed: "unknown",
      }),
    ).toStrictEqual({ after: dmPosition(thread[1]), through: dmPosition(thread[4]) });
  });

  it("falls back to the count when the last read message is not loaded", () => {
    expect(
      openingUnreadRange({
        ...base,
        read: { unread: 2, lastReadMessageId: "dm-elsewhere" },
        seed: "complete",
      }),
    ).toStrictEqual({ after: dmPosition(thread[2]), through: dmPosition(thread[4]) });
  });

  it("waits when the last read message has no partner message after it in the cache", () => {
    expect(
      openingUnreadRange({
        ...base,
        read: { unread: 9, lastReadMessageId: thread[4]?.id ?? null },
        seed: "unknown",
      }),
    ).toBeUndefined();
  });

  it.each<[string, ReadonlyArray<DmPositionRow>]>([
    ["an empty thread", []],
    ["a thread with only the viewer's messages", [message(2, VIEWER), message(1, VIEWER)]],
  ])("opens %s at the end before the conversation is known", (_label, rows) => {
    expect(
      openingUnreadRange({ ...base, read: undefined, newestFirst: rows, seed: "complete" }),
    ).toBeNull();
  });

  it("still waits on a local first page without partner messages", () => {
    expect(
      openingUnreadRange({
        ...base,
        read: undefined,
        newestFirst: [message(1, VIEWER)],
        seed: "unknown",
      }),
    ).toBeUndefined();
  });

  it("opens at the end when the first page fails", () => {
    expect(openingUnreadRange({ ...base, seed: "error" })).toBeNull();
  });

  it("treats a full confirmed page as possibly having older history", () => {
    expect(
      openingUnreadRange({
        ...base,
        read: { ...read, unread: 9 },
        pageSize: newestFirst.length,
        seed: "complete",
      }),
    ).toBeNull();
  });
});

describe("isOpeningRangeSettled", () => {
  it("settles once the first page is confirmed or nothing is unread", () => {
    expect(isOpeningRangeSettled({ unread: 2, lastReadMessageId: null }, "unknown")).toBe(false);
    expect(isOpeningRangeSettled({ unread: 2, lastReadMessageId: null }, "complete")).toBe(true);
    expect(isOpeningRangeSettled({ unread: 0, lastReadMessageId: null }, "unknown")).toBe(true);
    expect(isOpeningRangeSettled(undefined, "unknown")).toBe(false);
  });
});

describe("captureOpeningRead", () => {
  const cached = { unread: 2, lastReadMessageId: "dm-3" };
  const server = { unread: 4, lastReadMessageId: "dm-1" };

  it("captures the first read it sees, cached or confirmed", () => {
    expect(captureOpeningRead({ captured: undefined, live: cached, confirmed: false })).toEqual({
      read: cached,
      confirmed: false,
    });
    expect(captureOpeningRead({ captured: undefined, live: undefined, confirmed: false })).toBe(
      undefined,
    );
  });

  it("captures again once, when the conversation row is confirmed", () => {
    const first = { read: cached, confirmed: false };
    const reconciled = captureOpeningRead({ captured: first, live: server, confirmed: true });

    expect(reconciled).toEqual({ read: server, confirmed: true });
    expect(
      captureOpeningRead({
        captured: reconciled,
        live: { unread: 7, lastReadMessageId: "dm-0" },
        confirmed: true,
      }),
    ).toBe(reconciled);
  });

  it("keeps a cached read while the row is still unconfirmed", () => {
    const first = { read: cached, confirmed: false };

    expect(captureOpeningRead({ captured: first, live: server, confirmed: false })).toBe(first);
  });

  it("keeps the unread count it opened with when the confirmed row is already cleared", () => {
    const first = { read: cached, confirmed: false };
    const cleared = { unread: 0, lastReadMessageId: "dm-5" };

    expect(captureOpeningRead({ captured: first, live: cleared, confirmed: true })).toEqual({
      read: cached,
      confirmed: true,
    });
  });
});
