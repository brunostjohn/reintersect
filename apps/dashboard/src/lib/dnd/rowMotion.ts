export const ROW_MOTION_MS = 180;

export interface RowMove {
  readonly id: string;
  readonly dy: number;
}

export const flipDeltas = (
  previous: ReadonlyMap<string, number>,
  next: ReadonlyMap<string, number>,
): ReadonlyArray<RowMove> =>
  Array.from(next, ([id, top]) => ({ id, dy: (previous.get(id) ?? top) - top })).filter(
    ({ id, dy }) => previous.has(id) && Math.abs(dy) > 0.5,
  );
