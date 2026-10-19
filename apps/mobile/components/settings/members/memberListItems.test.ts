/// <reference types="jest" />

import type { WorkspaceInviteRowData, WorkspaceMemberRowData } from "./types";
import {
  inviteListItems,
  listLoadState,
  memberListItems,
  skeletonRowCount,
} from "./memberListItems";

const member = (id: string, role = "member"): WorkspaceMemberRowData => ({
  id,
  role,
  user: { email: `${id}@example.com`, firstName: id, lastName: null },
});

const invitation = (id: string): WorkspaceInviteRowData => ({
  id,
  email: `${id}@example.com`,
  role: "member",
  expiresAt: 0,
});

describe("listLoadState", () => {
  it("is ready as soon as rows exist, even while syncing or after an error", () => {
    expect(listLoadState({ detailsType: "unknown", count: 2 })).toBe("ready");
    expect(listLoadState({ detailsType: "cached", count: 2 })).toBe("ready");
    expect(listLoadState({ detailsType: "error", count: 2 })).toBe("ready");
  });

  it("is loading, failed or ready when there are no rows", () => {
    expect(listLoadState({ detailsType: "unknown", count: 0 })).toBe("loading");
    expect(listLoadState({ detailsType: "cached", count: 0 })).toBe("loading");
    expect(listLoadState({ detailsType: "error", count: 0 })).toBe("failed");
    expect(listLoadState({ detailsType: "complete", count: 0 })).toBe("ready");
  });
});

describe("skeletonRowCount", () => {
  it("draws skeletons only for rows the count query says exist", () => {
    expect(skeletonRowCount(undefined, 0)).toBe(0);
    expect(skeletonRowCount(0, 0)).toBe(0);
    expect(skeletonRowCount(1, 1)).toBe(0);
    expect(skeletonRowCount(3, 1)).toBe(2);
    expect(skeletonRowCount(40, 0)).toBe(6);
  });
});

describe("memberListItems", () => {
  it("pins your own row first and marks you wherever you appear", () => {
    const items = memberListItems({
      self: member("me", "owner"),
      rows: [member("ada"), member("bo", "admin")],
      myMemberId: "me",
      state: "ready",
      expectedCount: 3,
      errorMessage: "failed",
    });

    expect(items.map((item) => item.key)).toEqual(["me", "ada", "bo"]);
    expect(items.map((item) => item.kind === "member" && item.isMe)).toEqual([true, false, false]);
  });

  it("marks your row inside a filtered list", () => {
    const items = memberListItems({
      self: undefined,
      rows: [member("me", "admin"), member("bo", "admin")],
      myMemberId: "me",
      state: "ready",
      expectedCount: 2,
      errorMessage: "failed",
    });

    expect(items.map((item) => item.kind === "member" && item.isMe)).toEqual([true, false]);
  });

  it("follows the pinned row with skeletons for the rest of the expected count", () => {
    const items = memberListItems({
      self: member("me", "owner"),
      rows: [],
      myMemberId: "me",
      state: "loading",
      expectedCount: 4,
      errorMessage: "failed",
    });

    expect(items.map((item) => item.kind)).toEqual(["member", "skeleton", "skeleton", "skeleton"]);
  });

  it("puts the error row inside the card under the pinned row", () => {
    const items = memberListItems({
      self: member("me", "owner"),
      rows: [],
      myMemberId: "me",
      state: "failed",
      expectedCount: 4,
      errorMessage: "Couldn't load members",
    });

    expect(items.at(-1)).toEqual({ kind: "error", key: "error", message: "Couldn't load members" });
  });
});

describe("inviteListItems", () => {
  it("lists invitations, then skeletons while the first page loads", () => {
    expect(
      inviteListItems({
        rows: [invitation("one"), invitation("two")],
        state: "ready",
        expectedCount: 2,
        errorMessage: "failed",
      }).map((item) => item.key),
    ).toEqual(["one", "two"]);
    expect(
      inviteListItems({ rows: [], state: "loading", expectedCount: 2, errorMessage: "failed" }).map(
        (item) => item.kind,
      ),
    ).toEqual(["skeleton", "skeleton"]);
    expect(
      inviteListItems({ rows: [], state: "loading", expectedCount: undefined, errorMessage: "x" }),
    ).toEqual([]);
  });
});
