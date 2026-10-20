import type { BookmarkRow } from "./types";

export type BookmarkDialogMode =
  | { readonly kind: "add"; readonly parentId: string | null }
  | { readonly kind: "newFolder"; readonly bookmarkId?: string }
  | { readonly kind: "edit"; readonly bookmark: BookmarkRow };

export interface DeleteFolderTarget {
  readonly teamId: string;
  readonly id: string;
  readonly name: string;
  readonly count: number;
}

const createBookmarkDialogState = () => {
  let open = $state(false);
  let teamId = $state<string | null>(null);
  let mode = $state.raw<BookmarkDialogMode | null>(null);

  return {
    get open() {
      return open;
    },
    set open(value: boolean) {
      open = value;
    },
    get teamId() {
      return teamId;
    },
    set teamId(value: string | null) {
      teamId = value;
    },
    get mode() {
      return mode;
    },
    set mode(value: BookmarkDialogMode | null) {
      mode = value;
    },
  };
};

const createDeleteFolderDialogState = () => {
  let open = $state(false);
  let target = $state.raw<DeleteFolderTarget | null>(null);

  return {
    get open() {
      return open;
    },
    set open(value: boolean) {
      open = value;
    },
    get target() {
      return target;
    },
    set target(value: DeleteFolderTarget | null) {
      target = value;
    },
  };
};

export const bookmarkDialogState = createBookmarkDialogState();

export const deleteFolderDialogState = createDeleteFolderDialogState();

export const openAddBookmarkDialog = ({
  teamId,
  parentId,
}: {
  teamId: string;
  parentId: string | null;
}) => {
  bookmarkDialogState.teamId = teamId;
  bookmarkDialogState.mode = { kind: "add", parentId };
  bookmarkDialogState.open = true;
};

export const openNewFolderDialog = ({
  teamId,
  bookmarkId,
}: {
  teamId: string;
  bookmarkId?: string;
}) => {
  bookmarkDialogState.teamId = teamId;
  bookmarkDialogState.mode = { kind: "newFolder", bookmarkId };
  bookmarkDialogState.open = true;
};

export const openEditBookmarkDialog = ({
  teamId,
  bookmark,
}: {
  teamId: string;
  bookmark: BookmarkRow;
}) => {
  bookmarkDialogState.teamId = teamId;
  bookmarkDialogState.mode = { kind: "edit", bookmark };
  bookmarkDialogState.open = true;
};

export const openDeleteFolderDialog = (target: DeleteFolderTarget) => {
  deleteFolderDialogState.target = target;
  deleteFolderDialogState.open = true;
};
