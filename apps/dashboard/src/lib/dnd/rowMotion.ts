export const ROW_MOTION_MS = 180;

export interface RowMove {
  readonly id: string;
  readonly delta: number;
}

export const flipDeltas = (
  previous: ReadonlyMap<string, number>,
  next: ReadonlyMap<string, number>,
): ReadonlyArray<RowMove> =>
  Array.from(next, ([id, offset]) => ({ id, delta: (previous.get(id) ?? offset) - offset })).filter(
    ({ id, delta }) => previous.has(id) && Math.abs(delta) > 0.5,
  );
