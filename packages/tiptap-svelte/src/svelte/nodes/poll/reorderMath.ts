export interface RowBounds {
  readonly top: number;
  readonly bottom: number;
}

export interface DragGeometryOptions {
  readonly rows: readonly RowBounds[];
  readonly index: number;
  readonly offset: number;
}

export interface SlotOptions {
  readonly rows: readonly RowBounds[];
  readonly index: number;
  readonly target: number;
}

export interface SiblingShiftOptions extends SlotOptions {
  readonly sibling: number;
}

export interface MoveItemOptions<T> {
  readonly items: readonly T[];
  readonly from: number;
  readonly to: number;
}

const midpoint = (row: RowBounds) => (row.top + row.bottom) / 2;

export const clampOffset = ({ rows, index, offset }: DragGeometryOptions) =>
  Math.min(
    Math.max(offset, rows[0].top - rows[index].top),
    rows[rows.length - 1].bottom - rows[index].bottom,
  );

export const reorderTarget = ({ rows, index, offset }: DragGeometryOptions) => {
  const center = midpoint(rows[index]) + offset;
  const passedAbove = rows.slice(0, index).filter((row) => center <= midpoint(row)).length;
  const passedBelow = rows.slice(index + 1).filter((row) => center >= midpoint(row)).length;

  return index - passedAbove + passedBelow;
};

export const siblingShift = ({ rows, index, target, sibling }: SiblingShiftOptions) => {
  const gap = rows.length > 1 ? rows[1].top - rows[0].bottom : 0;
  const distance = rows[index].bottom - rows[index].top + gap;

  if (index < target && sibling > index && sibling <= target) return -distance;
  if (target < index && sibling >= target && sibling < index) return distance;
  return 0;
};

export const slotOffset = ({ rows, index, target }: SlotOptions) => {
  if (target > index) return rows[target].bottom - rows[index].bottom;
  if (target < index) return rows[target].top - rows[index].top;
  return 0;
};

export const moveItem = <T>({ items, from, to }: MoveItemOptions<T>) => {
  const rest = items.filter((_, position) => position !== from);

  return [...rest.slice(0, to), items[from], ...rest.slice(to)];
};
