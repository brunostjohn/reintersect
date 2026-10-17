/// <reference types="jest" />

import { firstUnreadMessageId } from "./dmUnread";

const PARTNER = "member-kai";
const VIEWER = "member-theo";

const rows = [
  { id: "dm-1", fromMemberId: VIEWER },
  { id: "dm-2", fromMemberId: PARTNER },
  { id: "dm-3", fromMemberId: PARTNER },
];

describe("firstUnreadMessageId", () => {
  it.each([
    { unread: 0, expected: null },
    { unread: 1, expected: "dm-3" },
    { unread: 2, expected: "dm-2" },
    { unread: 3, expected: null },
    { unread: 9, expected: null },
  ])("puts the divider for $unread unread at $expected", ({ unread, expected }) => {
    expect(firstUnreadMessageId({ rows, unread, partnerId: PARTNER })).toBe(expected);
  });

  it("has no divider before any rows load", () => {
    expect(firstUnreadMessageId({ rows: [], unread: 2, partnerId: PARTNER })).toBeNull();
  });
});
