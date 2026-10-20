import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
import { m } from "@reintersect/copy/messages";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AboutBookmarks from "./AboutBookmarks.svelte";
import AboutMembers from "./AboutMembers.svelte";

const { addBookmark, addMembers } = vi.hoisted(() => ({
  addBookmark: vi.fn(),
  addMembers: vi.fn(),
}));

vi.mock("$lib/components/teams/bookmarks", () => ({ openAddBookmarkDialog: addBookmark }));
vi.mock("$lib/components/teams/addMembersDialogState.svelte", () => ({
  openAddMembersDialog: addMembers,
}));
vi.mock("$lib/presence", () => ({ usePresence: () => undefined }));
vi.mock("$lib/prefetches/useCircleMembersPrefetchIntent.svelte", () => ({
  useCircleMembersPrefetchIntent: () => ({ attach: () => undefined }),
}));
vi.mock("$lib/prefetches/usePrefetchIntent.svelte", () => ({
  usePrefetchIntent: () => ({ active: false, attach: () => undefined }),
}));
vi.mock("$lib/components/teams/bookmarks/useCircleBookmarks.svelte", () => ({
  useCircleBookmarks: (options: () => { rows: ReadonlyArray<BookmarkRow> }) => ({
    get rows() {
      return options().rows;
    },
    folders: [],
    isPendingFor: () => false,
    get atLimit() {
      return options().rows.length >= TEAM_BOOKMARK_LIMIT;
    },
  }),
}));
vi.mock("$lib/components/teams/bookmarks/BookmarkRow.svelte", async () => ({
  default: (await import("$lib/components/ui/sidebar/PrefetchProbe.test.svelte")).default,
}));

const bookmark = (index: number): BookmarkRow => ({
  id: `bookmark-${index}`,
  teamId: "circle-1",
  parentId: null,
  kind: "link",
  name: `Link ${index}`,
  href: "https://example.com",
  emoji: null,
  position: String(index),
  addedByMemberId: null,
  createdAt: 0,
  updatedAt: 0,
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("About header actions", () => {
  it("opens add members from the header and hides it without permission", async () => {
    const { getAllByRole, queryByRole, rerender } = render(AboutMembers, {
      slug: "launch",
      members: [],
      count: undefined,
      canAddMembers: true,
    });
    const [action] = getAllByRole("button", { name: m.circles_sidebar_add_member() });

    expect(getAllByRole("button")).toHaveLength(1);
    expect(action.closest("[data-circle-about-header]")).not.toBeNull();
    await fireEvent.click(action);
    expect(addMembers).toHaveBeenCalledExactlyOnceWith("launch");
    await rerender({ canAddMembers: false });
    expect(queryByRole("button", { name: m.circles_sidebar_add_member() })).toBeNull();
  });

  it.each([{ rows: [] }, { rows: [bookmark(0)] }])(
    "offers one header bookmark action for $rows",
    async ({ rows }) => {
      const { getAllByRole, queryByRole, rerender } = render(AboutBookmarks, {
        teamId: "circle-1",
        rows,
        canManage: true,
      });
      const actions = getAllByRole("button", { name: m.circles_bookmarks_add() });

      expect(actions).toHaveLength(1);
      expect(actions[0].closest("[data-circle-about-header]")).not.toBeNull();
      await fireEvent.click(actions[0]);
      expect(addBookmark).toHaveBeenCalledExactlyOnceWith({ teamId: "circle-1", parentId: null });
      await rerender({ canManage: false });
      expect(queryByRole("button", { name: m.circles_bookmarks_add() })).toBeNull();
    },
  );

  it("disables bookmark creation at the limit", () => {
    const { getByRole } = render(AboutBookmarks, {
      teamId: "circle-1",
      rows: Array.from({ length: TEAM_BOOKMARK_LIMIT }, (_, index) => bookmark(index)),
      canManage: true,
    });
    const action = getByRole("button", { name: m.circles_bookmarks_add() });

    expect(action.hasAttribute("disabled")).toBe(true);
    expect(action.getAttribute("title")).toBe(
      m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT }),
    );
    expect(addBookmark).not.toHaveBeenCalled();
  });
});
