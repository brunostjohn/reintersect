import type { Checked } from "#shared/types";
import { createId } from "@paralleldrive/cuid2";
import { Array, HashMap, Option } from "effect";

type StoredIds = HashMap.HashMap<string, string>;

export const checkedValues = <A>(results: readonly Checked<A>[]) =>
  Array.map(results, (result) => result.value);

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
