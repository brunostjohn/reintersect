import type { JSONValue } from "ai";
import { Array, identity, Match, Order, Predicate, pipe, Record } from "effect";

const BY_KEY = Order.mapInput(Order.string, ([key]: readonly [string, unknown]) => key);

const canonicalJson = (value: unknown): JSONValue =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, identity),
    Match.when(Predicate.isNumber, identity),
    Match.when(Predicate.isBoolean, identity),
    Match.when(Array.isArray, (items) => Array.map(items, canonicalJson)),
    Match.when(Predicate.isRecord, (record) => canonicalJsonObject(record)),
    Match.orElse(() => null),
  );

export const canonicalJsonObject = (
  record: Readonly<Record<string, unknown>>,
): Readonly<Record<string, JSONValue>> =>
  pipe(
    Record.toEntries(record),
    Array.filter(([, entry]) => entry !== undefined),
    Array.sort(BY_KEY),
    Array.map(([key, entry]) => [key, canonicalJson(entry)] as const),
    Record.fromEntries,
  );

export const canonicalJsonText = (value: unknown) => JSON.stringify(canonicalJson(value));
