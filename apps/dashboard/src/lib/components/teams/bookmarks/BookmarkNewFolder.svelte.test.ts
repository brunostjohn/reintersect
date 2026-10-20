import { m } from "@reintersect/copy/messages";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bookmarkDialogState, openNewFolderDialog } from "./bookmarkDialogState.svelte";
import CircleBookmarkDialog from "./CircleBookmarkDialog.svelte";

const state = vi.hoisted(() => ({
  count: 0,
  add: vi.fn(() => "new-folder"),
  reorder: vi.fn(),
}));

vi.mock("$lib/components/teams/bookmarks/useCircleBookmarks.svelte", () => ({
  useCircleBookmarks: () => ({
    get count() {
      return state.count;
    },
    folders: [],
    add: state.add,
    reorder: state.reorder,
  }),
}));
vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  useIsPhone: () => ({ current: false }),
}));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => ({ current: undefined }) }));
vi.mock("@reintersect/tiptap-svelte", () => ({ useExternalReferenceAdapter: () => undefined }));

beforeEach(() => {
  vi.clearAllMocks();
  state.count = 0;
  bookmarkDialogState.open = false;
});
afterEach(cleanup);

it("creates a folder and moves the selected bookmark into it", async () => {
  render(CircleBookmarkDialog);
  openNewFolderDialog({ teamId: "circle", bookmarkId: "existing-link" });
  await tick();
  await fireEvent.input(await screen.findByLabelText(m.common_forms_name()), {
    target: { value: "Reading" },
  });
  await fireEvent.click(screen.getByRole("button", { name: m.circles_bookmarks_create_folder() }));

  expect(state.add).toHaveBeenCalledExactlyOnceWith({
    name: "Reading",
    emoji: null,
    parentId: null,
    kind: "folder",
    href: null,
  });
  expect(state.reorder).toHaveBeenCalledExactlyOnceWith(
    {
      id: "existing-link",
      parentId: "new-folder",
      position: expect.any(String),
      beforeId: null,
      afterId: null,
    },
    "menu",
  );
});

it("does not create or move anything when cancelled", async () => {
  render(CircleBookmarkDialog);
  openNewFolderDialog({ teamId: "circle", bookmarkId: "existing-link" });
  await tick();
  await fireEvent.click(await screen.findByRole("button", { name: m.common_actions_cancel() }));
  expect(state.add).not.toHaveBeenCalled();
  expect(state.reorder).not.toHaveBeenCalled();
});

it("disables creating a folder when the circle is at its bookmark limit", async () => {
  state.count = TEAM_BOOKMARK_LIMIT;
  render(CircleBookmarkDialog);
  openNewFolderDialog({ teamId: "circle", bookmarkId: "existing-link" });
  await tick();
  expect(
    (await screen.findByRole("button", { name: m.circles_bookmarks_create_folder() })).hasAttribute(
      "disabled",
    ),
  ).toBe(true);
});
