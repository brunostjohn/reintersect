import { createId } from "@paralleldrive/cuid2";
import { Array, Either, HashMap, Option } from "effect";

type StoredIds = HashMap.HashMap<string, string>;

export const withFallback = <A, E>(items: readonly A[], results: readonly Either.Either<A, E>[]) =>
  Array.zipWith(results, items, (result, item) => Either.getOrElse(result, () => item));

export const assignStoredIds = <A extends { readonly id: string }>(items: readonly A[]) =>
  HashMap.fromIterable(Array.map(items, (item) => [item.id, createId()] as const));

const storedId = (stored: StoredIds, wireId: string) =>
  Option.getOrElse(HashMap.get(stored, wireId), () => wireId);

export const storedIdRefs = (stored: StoredIds, wireIds: readonly string[]) =>
  Array.map(wireIds, (wireId) => storedId(stored, wireId));

export const withStoredIds = <A extends { readonly id: string }>(
  stored: StoredIds,
  items: readonly A[],
) => Array.map(items, (item) => ({ ...item, id: storedId(stored, item.id) }));
