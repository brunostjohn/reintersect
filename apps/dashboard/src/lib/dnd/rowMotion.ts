export const ROW_MOTION_MS = 180;

export interface RowOffset {
  readonly x: number;
  readonly y: number;
}

export interface RowMove {
  readonly id: string;
  readonly dx: number;
  readonly dy: number;
}

export const flipDeltas = (
  previous: ReadonlyMap<string, RowOffset>,
  next: ReadonlyMap<string, RowOffset>,
): ReadonlyArray<RowMove> =>
  Array.from(next, ([id, offset]) => {
    const before = previous.get(id) ?? offset;

    return { id, dx: before.x - offset.x, dy: before.y - offset.y };
  }).filter(({ id, dx, dy }) => previous.has(id) && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5));
