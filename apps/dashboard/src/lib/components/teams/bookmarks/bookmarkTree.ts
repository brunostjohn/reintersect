import type { DragInput, DragOverOptions } from "$lib/dnd/dragState";
import type { DropPosition } from "$lib/dnd/sortable";
import type {
  BookmarkDragState,
  BookmarkDropPosition,
  BookmarkKind,
  BookmarkMoveDirection,
  BookmarkMoveIntent,
  BookmarkRow,
  FlatBookmark,
} from "./types";
import { Array, Order } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { beginDrag, trackDragOver } from "$lib/dnd/dragState";
import { moveIntent, resolveDrop } from "$lib/dnd/sortable";

type Rows = ReadonlyArray<BookmarkRow>;

const NEST_ZONE_START = 0.25;
const NEST_ZONE_END = 0.75;

const byPositionThenId = Order.combine(
  Order.mapInput(Order.string, (row: BookmarkRow) => row.position),
  Order.mapInput(Order.string, (row: BookmarkRow) => row.id),
);

const findRow = (rows: Rows, id: string) => rows.find((row) => row.id === id);

export const siblingsOf = ({ rows, parentId }: { rows: Rows; parentId: string | null }) =>
  rows.filter((row) => row.parentId === parentId);

export const foldersOf = (rows: Rows) =>
  rows.filter((row) => row.parentId === null && row.kind === "folder");

export const childrenCount = ({ rows, folderId }: { rows: Rows; folderId: string }) =>
  siblingsOf({ rows, parentId: folderId }).length;

export const flattenTree = ({ rows, expanded }: { rows: Rows; expanded: ReadonlySet<string> }) =>
  Array.flatMap(siblingsOf({ rows, parentId: null }), (row): FlatBookmark[] => {
    const self: FlatBookmark = { row, depth: 0 };

    if (row.kind !== "folder" || !expanded.has(row.id)) return [self];

    return [
      self,
      ...Array.map(
        siblingsOf({ rows, parentId: row.id }),
        (child): FlatBookmark => ({
          row: child,
          depth: 1,
        }),
      ),
    ];
  });

interface ResolveBookmarkDropPositionOptions {
  readonly pointerY: number | null;
  readonly targetRect: { readonly top: number; readonly height: number };
  readonly targetKind: BookmarkKind;
  readonly draggedKind: BookmarkKind;
  readonly dragInput: DragInput | null | undefined;
  readonly fallback: DropPosition | null;
}

export const resolveBookmarkDropPosition = ({
  pointerY,
  targetRect,
  targetKind,
  draggedKind,
  dragInput,
  fallback,
}: ResolveBookmarkDropPositionOptions): BookmarkDropPosition | null => {
  if (pointerY === null) return fallback;

  const ratio = (pointerY - targetRect.top) / targetRect.height;
  const nestable = targetKind === "folder" && draggedKind === "link" && dragInput !== "keyboard";

  if (nestable && ratio >= NEST_ZONE_START && ratio <= NEST_ZONE_END) return "nest";

  return ratio < 0.5 ? "before" : "after";
};

export const beginBookmarkDrag = (
  drag: BookmarkDragState | null,
  draggedId: string,
): BookmarkDragState => {
  const next = beginDrag<BookmarkDropPosition>(drag, draggedId);

  return drag !== null && next === drag ? drag : { ...next, placement: null, placedAt: null };
};

interface ResolveBookmarkDropOptions {
  readonly rows: Rows;
  readonly draggedId: string;
  readonly targetId: string | null;
  readonly dropPosition: BookmarkDropPosition | null;
}

interface NestIntentOptions {
  readonly rows: Rows;
  readonly dragged: BookmarkRow;
  readonly folder: BookmarkRow;
}

const nestIntent = ({ rows, dragged, folder }: NestIntentOptions): BookmarkMoveIntent | null => {
  if (folder.kind !== "folder" || dragged.kind !== "link") return null;

  const children = siblingsOf({ rows, parentId: folder.id });
  const lastChild = children.filter(({ id }) => id !== dragged.id).at(-1);

  if (children.at(-1)?.id === dragged.id) return null;

  return {
    id: dragged.id,
    parentId: folder.id,
    position: generateKeyBetween(lastChild?.position ?? null, null),
    beforeId: lastChild?.id ?? null,
    afterId: null,
  };
};

interface SiblingIntentOptions {
  readonly rows: Rows;
  readonly draggedId: string;
  readonly target: BookmarkRow;
  readonly dropPosition: DropPosition;
}

const siblingIntent = (options: SiblingIntentOptions): BookmarkMoveIntent | null => {
  const { parentId } = options.target;
  const intent = resolveDrop({
    items: siblingsOf({ rows: options.rows, parentId }),
    draggedId: options.draggedId,
    targetId: options.target.id,
    dropPosition: options.dropPosition,
  });

  return intent === null ? null : { ...intent, parentId };
};

export const resolveBookmarkDrop = ({
  rows,
  draggedId,
  targetId,
  dropPosition,
}: ResolveBookmarkDropOptions): BookmarkMoveIntent | null => {
  if (targetId === null || dropPosition === null || targetId === draggedId) return null;

  const dragged = findRow(rows, draggedId);
  const target = findRow(rows, targetId);

  if (dragged === undefined || target === undefined) return null;

  if (dragged.kind === "folder") {
    const rootTarget = target.parentId === null ? target : findRow(rows, target.parentId);

    if (rootTarget === undefined || rootTarget.id === draggedId) return null;
    if (dropPosition === "nest") return null;

    return siblingIntent({ rows, draggedId, target: rootTarget, dropPosition });
  }

  if (dropPosition === "nest") return nestIntent({ rows, dragged, folder: target });

  return siblingIntent({ rows, draggedId, target, dropPosition });
};

interface PreviewBookmarkOrderOptions extends ResolveBookmarkDropOptions {
  readonly expanded: ReadonlySet<string>;
}

export const previewBookmarkOrder = ({ expanded, ...options }: PreviewBookmarkOrderOptions) => {
  const original = flattenTree({ rows: options.rows, expanded });
  const intent = options.dropPosition === "nest" ? null : resolveBookmarkDrop(options);

  if (intent === null) return original;

  const moved = Array.sort(
    Array.map(options.rows, (row) =>
      row.id === intent.id ? { ...row, parentId: intent.parentId, position: intent.position } : row,
    ),
    byPositionThenId,
  );
  const preview = flattenTree({ rows: moved, expanded });
  const unchanged =
    preview.length === original.length &&
    preview.every(
      (entry, index) =>
        entry.row.id === original[index]?.row.id && entry.depth === original[index]?.depth,
    );

  return unchanged ? original : preview;
};

interface MoveBookmarkIntentOptions {
  readonly rows: Rows;
  readonly id: string;
  readonly direction: BookmarkMoveDirection;
}

export const moveBookmarkIntent = ({
  rows,
  id,
  direction,
}: MoveBookmarkIntentOptions): BookmarkMoveIntent | null => {
  const row = findRow(rows, id);

  if (row === undefined) return null;

  const intent = moveIntent({
    items: siblingsOf({ rows, parentId: row.parentId }),
    id,
    direction: direction === "up" ? "before" : "after",
  });

  return intent === null ? null : { ...intent, parentId: row.parentId };
};

interface MoveToFolderIntentOptions {
  readonly rows: Rows;
  readonly id: string;
  readonly folderId: string | null;
}

export const moveToFolderIntent = ({
  rows,
  id,
  folderId,
}: MoveToFolderIntentOptions): BookmarkMoveIntent | null => {
  const row = findRow(rows, id);
  const isRootFolder =
    folderId === null || foldersOf(rows).some((folder) => folder.id === folderId);

  if (row === undefined || row.kind === "folder" || row.parentId === folderId) return null;
  if (!isRootFolder) return null;

  const last = siblingsOf({ rows, parentId: folderId }).at(-1);

  return {
    id,
    parentId: folderId,
    position: generateKeyBetween(last?.position ?? null, null),
    beforeId: last?.id ?? null,
    afterId: null,
  };
};

const PLACEMENT_SETTLE_MS = 250;
const PLACEMENT_SETTLE_PX = 6;

interface TrackBookmarkDragOverOptions extends DragOverOptions<BookmarkDropPosition> {
  readonly rows: Rows;
  readonly pointerY: number | null;
  readonly now: number;
}

const settling = (
  drag: BookmarkDragState,
  { pointerY, now }: Pick<TrackBookmarkDragOverOptions, "pointerY" | "now">,
) =>
  drag.placedAt !== null &&
  now - drag.placedAt.time < PLACEMENT_SETTLE_MS &&
  pointerY !== null &&
  drag.placedAt.pointerY !== null &&
  Math.abs(pointerY - drag.placedAt.pointerY) < PLACEMENT_SETTLE_PX;

export const trackBookmarkDragOver = (
  drag: BookmarkDragState | null,
  { rows, pointerY, now, ...over }: TrackBookmarkDragOverOptions,
): BookmarkDragState | null => {
  const next = trackDragOver(drag, over);

  if (next === null || next === drag) return next;
  if (next.targetId === null) return { ...next, placement: null };

  const resolvable =
    resolveBookmarkDrop({
      rows,
      draggedId: next.draggedId,
      targetId: next.targetId,
      dropPosition: next.dropPosition,
    }) !== null;

  if (!resolvable) return drag;
  if (next.dropPosition === null || next.dropPosition === "nest") return next;

  const placement = { targetId: next.targetId, dropPosition: next.dropPosition };
  const unchanged =
    drag?.placement?.targetId === placement.targetId &&
    drag.placement.dropPosition === placement.dropPosition;

  if (unchanged) return { ...next, placement };
  if (drag !== null && settling(drag, { pointerY, now })) return drag;

  return { ...next, placement, placedAt: { time: now, pointerY } };
};
