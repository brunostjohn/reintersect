import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { DragState } from "$lib/dnd/dragState";
import type { DropPosition, ReorderIntent } from "$lib/dnd/sortable";

export type BookmarkRow = QueryResultType<typeof queries.teamBookmarks.forCircle>[number];

export type BookmarkKind = BookmarkRow["kind"];

export type BookmarkResourceRow = QueryResultType<typeof queries.connectorResources.byRefs>[number];

export type BookmarkResource = Pick<BookmarkResourceRow, "externalRef" | "details">;

export interface BookmarkFavicon {
  readonly id: string;
  readonly key: string;
}

export type BookmarkDropPosition = DropPosition | "nest";

export type BookmarkMoveMethod = "drag" | "menu";

export type BookmarkMoveDirection = "up" | "down";

export interface BookmarkPlacement {
  readonly targetId: string;
  readonly dropPosition: DropPosition;
}

export interface BookmarkPlacementMark {
  readonly time: number;
  readonly pointerY: number | null;
}

export interface BookmarkDragState extends DragState<BookmarkDropPosition> {
  readonly placement: BookmarkPlacement | null;
  readonly placedAt: BookmarkPlacementMark | null;
}

export interface BookmarkMoveIntent extends ReorderIntent {
  readonly parentId: string | null;
}

export interface FlatBookmark {
  readonly row: BookmarkRow;
  readonly depth: 0 | 1;
}

export interface AddBookmarkInput {
  readonly parentId: string | null;
  readonly kind: BookmarkKind;
  readonly name: string;
  readonly href: string | null;
  readonly emoji: string | null;
}

export interface UpdateBookmarkInput {
  readonly id: string;
  readonly name: string;
  readonly href: string | null;
  readonly emoji: string | null;
}

export interface AddFolderWithLinkInput {
  readonly folderName: string;
  readonly folderEmoji: string | null;
  readonly link: Omit<AddBookmarkInput, "parentId" | "kind">;
}
