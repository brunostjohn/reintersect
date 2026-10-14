import type { Pseudonymiser } from "./types.ts";
import { Array, Option } from "effect";

export const dayOf = (at: Date) => at.toISOString().slice(0, 10);

export const windowOf = (teamId: string, at: Date) => `${teamId}:${dayOf(at)}`;

export const inIdOrder = <A extends { readonly id: string }>(
  ids: ReadonlyArray<string>,
  rows: ReadonlyArray<A>,
) => {
  const byId = new Map(Array.map(rows, (row) => [row.id, row] as const));

  return Array.filterMap(ids, (id) => Option.fromNullable(byId.get(id)));
};

export const idsWithPrefix = (ids: ReadonlyArray<string>, prefix: string) =>
  Array.filterMap(ids, (id) =>
    Option.liftPredicate(id.slice(prefix.length), () => id.startsWith(prefix)),
  );

export const isoOrNull = (date: Date | null) =>
  Option.getOrNull(Option.map(Option.fromNullable(date), (value) => value.toISOString()));

export interface ScrubNullableOptions {
  readonly pseudonymiser: Pseudonymiser;
  readonly window: string;
  readonly value: string | null;
}

export const scrubNullable = ({ pseudonymiser, window, value }: ScrubNullableOptions) =>
  Option.getOrNull(
    Option.map(Option.fromNullable(value), (text) => pseudonymiser.text(window, text)),
  );
