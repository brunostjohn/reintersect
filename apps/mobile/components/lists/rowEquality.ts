import { Array, Predicate } from "effect";

const ENTRY_DEPTH = 3;

const PLAIN_PROTOTYPES: ReadonlyArray<unknown> = [Object.prototype, null];

const isPlainRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Predicate.isRecord(value) && PLAIN_PROTOTYPES.includes(Object.getPrototypeOf(value));

export const sameWithin =
  (depth: number) =>
  (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b)) return true;
    if (depth <= 0) return false;

    const nested = sameWithin(depth - 1);

    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((value, index) => nested(value, b[index]));
    }
    if (!(isPlainRecord(a) && isPlainRecord(b))) return false;

    const keys = Object.keys(a);

    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && nested(a[key], b[key]))
    );
  };

const sameEntry = sameWithin(ENTRY_DEPTH);

export const sameEntryRowProps = <P extends { readonly entry: object }>(prev: P, next: P) => {
  const keys = Object.keys(prev);

  return (
    keys.length === Object.keys(next).length &&
    keys.every((key) =>
      key === "entry"
        ? sameEntry(prev.entry, next.entry)
        : Object.is(Reflect.get(prev, key), Reflect.get(next, key)),
    )
  );
};
