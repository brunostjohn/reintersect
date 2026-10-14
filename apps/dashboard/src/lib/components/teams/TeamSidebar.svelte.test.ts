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

const memberCount = vi.hoisted(() => ({
  current: undefined as { count: number; capped: boolean } | undefined,
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => meMember }));
vi.mock("$lib/hooks/useCircle.svelte", () => ({ useCircleMemberCount: () => memberCount }));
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
vi.mock("$lib/prefetches/useCircleMembersPrefetchIntent.svelte", () => ({
  useCircleMembersPrefetchIntent: () => ({ attach: () => undefined }),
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
  memberCount.current = undefined;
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
    viewerJoined: true,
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
    viewerJoined: true,
    slug: "product",
    teamId: "circle-1",
  });

  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });
  expect(roster.querySelectorAll("li[aria-hidden='true']")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: m.circles_sidebar_add_member() })).toBeNull();
});

test("leaves a viewer who is only peeking out of the members", () => {
  meMember.current = {
    id: "self",
    user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
  };
  meMember.incomplete = false;

  render(TeamSidebar, {
    bookmarks,
    canAddMembers: false,
    canManageBookmarks: false,
    members,
    viewerJoined: false,
    slug: "product",
    teamId: "circle-1",
  });

  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });

  expect(screen.queryByText("Ada Lovelace")).toBeNull();
  expect(screen.getByText("Grace Hopper")).toBeTruthy();
  expect(roster.querySelectorAll("li")).toHaveLength(1);
  expect(roster.getAttribute("aria-busy")).toBe("false");
});

test("does not wait for the viewer's profile when they have not joined", () => {
  render(TeamSidebar, {
    bookmarks,
    canAddMembers: false,
    canManageBookmarks: false,
    members,
    viewerJoined: false,
    slug: "product",
    teamId: "circle-1",
  });

  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });

  expect(roster.getAttribute("aria-busy")).toBe("false");
  expect(roster.querySelectorAll("li[aria-hidden='true']")).toHaveLength(0);
});

const crowd = Array.from({ length: 12 }, (_, index) => ({
  id: `circle-member-crowd-${index}`,
  memberId: `member-crowd-${index}`,
  member: {
    id: `member-crowd-${index}`,
    user: { firstName: "Teammate", lastName: `${index}`, name: `Teammate ${index}` },
  },
})) as unknown as Members;

const renderCrowd = (viewerJoined: boolean) =>
  render(TeamSidebar, {
    bookmarks,
    canAddMembers: false,
    canManageBookmarks: false,
    members: crowd,
    viewerJoined,
    slug: "product",
    teamId: "circle-1",
  });

test("links to the circle's members settings when more people joined than the roster shows", () => {
  memberCount.current = { count: 40, capped: false };

  renderCrowd(false);

  const seeAll = screen.getByRole("link", {
    name: m.circles_sidebar_members_see_all({ count: 40 }),
  });

  expect(seeAll.getAttribute("href")).toMatch(/\/settings\/circle\/product\/members$/);
  expect(screen.getByText("Teammate 11")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
});

test("says a capped count when the circle has more members than the count reads", () => {
  memberCount.current = { count: 99, capped: true };

  renderCrowd(false);

  expect(
    screen.getByRole("link", { name: m.circles_sidebar_members_see_all_capped({ count: 99 }) }),
  ).toBeTruthy();
});

test("leaves the link out when the roster already shows everyone", () => {
  memberCount.current = { count: 13, capped: false };
  meMember.current = {
    id: "self",
    user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
  };
  meMember.incomplete = false;

  renderCrowd(true);

  expect(
    screen.queryByRole("link", { name: m.circles_sidebar_members_see_all({ count: 13 }) }),
  ).toBeNull();
});

test("waits for the count before offering the link", () => {
  renderCrowd(false);

  expect(document.querySelector("[data-team-sidebar-show-more]")).toBeNull();
});
