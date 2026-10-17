/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import {
  cappedCount,
  filterCount,
  inviteTargetOf,
  membersCountLabel,
  membersFilterItems,
  parseMembersFilter,
  pendingInvitesParams,
  pinsSelf,
  roleForFilter,
  searchTermOf,
  wantsInviteSheet,
} from "./membersFilters";

jest.mock("@reintersect/zero", () => ({ MEMBER_COUNT_LIMIT: 100 }));
jest.mock("@reintersect/zero/helpers", () => ({ SEARCH_TERM_MAX_LENGTH: 100 }));

const COUNTS = { all: 12, admins: 3, members: 9, pending: 0 };

describe("route params", () => {
  it("reads the filter param and ignores unknown values", () => {
    expect(parseMembersFilter("pending")).toBe("pending");
    expect(parseMembersFilter(["admins", "members"])).toBe("admins");
    expect(parseMembersFilter("everyone")).toBeNull();
    expect(parseMembersFilter(undefined)).toBeNull();
  });

  it("opens the invite sheet only for invite=true", () => {
    expect(wantsInviteSheet("true")).toBe(true);
    expect(wantsInviteSheet(["true"])).toBe(true);
    expect(wantsInviteSheet("false")).toBe(false);
    expect(wantsInviteSheet(undefined)).toBe(false);
  });

  it("keeps the invite, landing and circle params on the pending invites redirect", () => {
    const landing = "/circles/product/conversation/post-1";

    expect(pendingInvitesParams({ invite: "true", landing, circle: "circle-1" })).toEqual({
      filter: "pending",
      invite: "true",
      landing,
      circle: "circle-1",
    });
    expect(pendingInvitesParams({})).toEqual({ filter: "pending" });
    expect(pendingInvitesParams({ circle: ["circle-1", "circle-2"] })).toEqual({
      filter: "pending",
      circle: "circle-1",
    });
  });

  it("reads the invite target from the landing and circle params", () => {
    expect(inviteTargetOf({ landing: "/people/all", circle: ["circle-1"] })).toEqual({
      landingPath: "/people/all",
      circleId: "circle-1",
    });
    expect(inviteTargetOf({})).toEqual({ landingPath: undefined, circleId: undefined });
  });
});

describe("filters", () => {
  it("trims the search term and caps it at the query limit", () => {
    expect(searchTermOf("  ada  ")).toBe("ada");
    expect(searchTermOf("a".repeat(150))).toHaveLength(100);
  });

  it("maps only the role filters to a role query arg", () => {
    expect(roleForFilter(null)).toBeUndefined();
    expect(roleForFilter("pending")).toBeUndefined();
    expect(roleForFilter("admins")).toBe("admins");
    expect(roleForFilter("members")).toBe("members");
  });

  it("pins your own row only on the unfiltered, unsearched list", () => {
    expect(pinsSelf(null, "")).toBe(true);
    expect(pinsSelf(null, "ada")).toBe(false);
    expect(pinsSelf("admins", "")).toBe(false);
    expect(pinsSelf("pending", "")).toBe(false);
  });

  it("reads the count for the selected filter", () => {
    expect(filterCount(null, COUNTS)).toBe(12);
    expect(filterCount("admins", COUNTS)).toBe(3);
    expect(filterCount("pending", COUNTS)).toBe(0);
  });
});

describe("counts", () => {
  it("caps counts at 99+ and hides empty counts", () => {
    expect(cappedCount(undefined)).toBeUndefined();
    expect(cappedCount(0)).toBeUndefined();
    expect(cappedCount(5)).toBe("5");
    expect(cappedCount(99)).toBe("99");
    expect(cappedCount(100)).toBe("99+");
    expect(cappedCount(250)).toBe("99+");
  });

  it("labels the toolbar count like the web", () => {
    expect(membersCountLabel({ filter: null, length: 3, searching: true })).toBeUndefined();
    expect(
      membersCountLabel({ filter: null, length: undefined, searching: false }),
    ).toBeUndefined();
    expect(membersCountLabel({ filter: null, length: 3, searching: false })).toBe(
      m.settings_workspace_members_count({ count: 3 }),
    );
    expect(membersCountLabel({ filter: "admins", length: 100, searching: false })).toBe(
      m.settings_workspace_members_count_capped({ count: 99 }),
    );
    expect(membersCountLabel({ filter: "pending", length: 4, searching: false })).toBe(
      m.settings_workspace_members_pending_count({ count: 4 }),
    );
  });
});

describe("filter menu", () => {
  it("lists All, Admins, Members and Pending invites with capped counts and a check", () => {
    const onSelect = jest.fn();
    const items = membersFilterItems({
      selected: "admins",
      counts: { ...COUNTS, all: 140 },
      onSelect,
    });

    expect(items.map(({ label }) => label)).toEqual([
      m.common_labels_all(),
      m.settings_workspace_members_filter_admins(),
      m.common_labels_members(),
      m.settings_workspace_members_filter_pending(),
    ]);
    expect(items.map(({ subtitle }) => subtitle)).toEqual(["99+", "3", "9", undefined]);
    expect(items.map(({ checked }) => checked)).toEqual([false, true, false, false]);

    items[0]?.onPress?.();
    items[3]?.onPress?.();

    expect(onSelect).toHaveBeenNthCalledWith(1, null);
    expect(onSelect).toHaveBeenNthCalledWith(2, "pending");
  });
});
