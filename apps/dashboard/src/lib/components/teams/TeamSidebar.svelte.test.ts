import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import TeamSidebar from "./TeamSidebar.svelte";

type Members = NonNullable<QueryResultType<typeof queries.circles.thisCircle>>["teamMembers"];

const meMember = vi.hoisted(() => ({
  current: undefined as
    | { id: string; user: { firstName: string; lastName: string; name: string } }
    | undefined,
  incomplete: true,
  stale: false,
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => meMember }));
vi.mock("$lib/components/teams/bookmarks/CircleBookmarks.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/chatArchive/ChatArchiveHeaderEntry.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/connect/roster/ChatRosterSidebar.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/ui/AvatarWrapper.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/prefetches/useOrgMembersPrefetchIntent.svelte", () => ({
  useOrgMembersPrefetchIntent: () => ({ attach: () => undefined }),
}));

const members = [
  {
    id: "circle-member-1",
    memberId: "member-1",
    member: {
      id: "member-1",
      user: { firstName: "Grace", lastName: "Hopper", name: "Grace Hopper" },
    },
  },
] as unknown as Members;

const bookmarks = [
  { id: "bookmark-1", teamId: "circle-1", name: "Team guide" },
] as unknown as ReadonlyArray<BookmarkRow>;

afterEach(() => {
  cleanup();
  meMember.current = undefined;
  meMember.incomplete = true;
  meMember.stale = false;
});

test("shows cached circle members beside loaded bookmarks while detail is incomplete", () => {
  meMember.current = {
    id: "self",
    user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
  };

  render(TeamSidebar, {
    bookmarks,
    bookmarksLoading: true,
    canAddMembers: true,
    canManageBookmarks: true,
    members,
    membersLoading: true,
    slug: "product",
    teamId: "circle-1",
  });

  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });
  expect(roster.getAttribute("aria-busy")).toBe("true");
  expect(screen.getByText("Ada Lovelace")).toBeTruthy();
  expect(screen.getByText("Grace Hopper")).toBeTruthy();
  expect(roster.querySelectorAll("li[aria-hidden='true']")).toHaveLength(0);
  expect(screen.queryByRole("button", { name: m.circles_sidebar_add_member() })).toBeNull();
});

test("keeps an empty pending roster in the skeleton state", () => {
  render(TeamSidebar, {
    bookmarks,
    canAddMembers: true,
    canManageBookmarks: false,
    members: [] as unknown as Members,
    membersLoading: true,
    slug: "product",
    teamId: "circle-1",
  });

  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });
  expect(roster.querySelectorAll("li[aria-hidden='true']")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: m.circles_sidebar_add_member() })).toBeNull();
});
