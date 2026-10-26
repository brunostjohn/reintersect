import type { ActivityItemSource } from "./activityEntry";
import { Array, Order } from "effect";

export type ActivityHeld = ReadonlyMap<string, number>;

export const NOTHING_HELD: ActivityHeld = new Map();

export interface WithHeldRowsOptions<TRow extends ActivityItemSource> {
  readonly loaded: ReadonlyArray<TRow>;
  readonly retained: ReadonlyArray<TRow>;
  readonly held: ActivityHeld;
}

const isHidden = (row: ActivityItemSource) =>
  (row.deletedAt ?? null) !== null ||
  (row.snoozedUntil ?? null) !== null ||
  row.snoozeUntilReply === true;

export const holdActivityRow = (
  held: ActivityHeld,
  { id, lastEventAt }: Pick<ActivityItemSource, "id" | "lastEventAt">,
) => (held.has(id) ? held : new Map(held).set(id, lastEventAt));

export const withHeldRows = <TRow extends ActivityItemSource>({
  loaded,
  retained,
  held,
}: WithHeldRowsOptions<TRow>) => {
  if (held.size === 0) return loaded;

  const kept = Array.filter(retained, (row) => held.has(row.id) && !isHidden(row));
  const keptIds = new Set(Array.map(kept, ({ id }) => id));
  const placementOf = (row: TRow) => held.get(row.id) ?? row.lastEventAt;
  const order = Order.combine(
    Order.reverse(Order.mapInput(Order.number, placementOf)),
    Order.reverse(Order.mapInput(Order.string, ({ id }: TRow) => id)),
  );

  return Array.sort(
    Array.appendAll(
      Array.filter(loaded, ({ id }) => !keptIds.has(id)),
      kept,
    ),
    order,
  );
};
