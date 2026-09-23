import { generateKeyBetween } from "jittered-fractional-indexing";

export interface SortableRow {
  readonly id: string;
}

export interface PositionedRow extends SortableRow {
  readonly position: string;
}

export type DropPosition = "before" | "after";

export interface PreviewOrderOptions<T extends SortableRow> {
  readonly items: ReadonlyArray<T>;
  readonly draggedId: string;
  readonly targetId: string | null;
  readonly dropPosition: DropPosition | null;
}

export type ResolveDropOptions = PreviewOrderOptions<PositionedRow>;

export interface MoveIntentOptions<T extends PositionedRow> {
  readonly items: ReadonlyArray<T>;
  readonly id: string;
  readonly direction: DropPosition;
}

export interface ReorderIntent {
  readonly id: string;
  readonly position: string;
  readonly beforeId: string | null;
  readonly afterId: string | null;
}

const resolveInsertion = <T extends SortableRow>({
  items,
  draggedId,
  targetId,
  dropPosition,
}: PreviewOrderOptions<T>) => {
  if (targetId === null || dropPosition === null || targetId === draggedId) return null;

  const remaining = items.filter(({ id }) => id !== draggedId);
  const targetIndex = remaining.findIndex(({ id }) => id === targetId);

  if (targetIndex === -1) return null;

  return { remaining, insertIndex: dropPosition === "before" ? targetIndex : targetIndex + 1 };
};

export const previewOrder = <T extends SortableRow>(
  options: PreviewOrderOptions<T>,
): ReadonlyArray<T> => {
  const insertion = resolveInsertion(options);
  const dragged = options.items.find(({ id }) => id === options.draggedId);

  if (insertion === null || dragged === undefined) return options.items;

  const ordered = insertion.remaining.toSpliced(insertion.insertIndex, 0, dragged);
  const unchanged = ordered.every((row, index) => row === options.items[index]);

  return unchanged ? options.items : ordered;
};

export const resolveDrop = (options: ResolveDropOptions): ReorderIntent | null => {
  const insertion = resolveInsertion(options);

  if (insertion === null) return null;

  const before = insertion.remaining[insertion.insertIndex - 1] ?? null;
  const after = insertion.remaining[insertion.insertIndex] ?? null;

  if (before !== null && after !== null && before.position >= after.position) return null;

  try {
    return {
      id: options.draggedId,
      position: generateKeyBetween(before?.position ?? null, after?.position ?? null),
      beforeId: before?.id ?? null,
      afterId: after?.id ?? null,
    };
  } catch {
    return null;
  }
};

export const moveIntent = <T extends PositionedRow>({
  items,
  id,
  direction,
}: MoveIntentOptions<T>) => {
  const index = items.findIndex((row) => row.id === id);
  const neighbour = items[direction === "before" ? index - 1 : index + 1];

  if (index === -1 || neighbour === undefined) return null;

  return resolveDrop({ items, draggedId: id, targetId: neighbour.id, dropPosition: direction });
};
