import type { CircleDraftChannel } from "./types";
import { Array, pipe } from "effect";
import { CHANNEL_NAME_ORDER } from "./circleDraftGroup";

export interface SearchEntry {
  readonly id: string;
  readonly name: string;
}

export const normalizeSearchQuery = (query: string) =>
  query.trim().replace(/^#+/, "").trim().toLowerCase();

export const searchIndex = (channels: Iterable<Pick<CircleDraftChannel, "id" | "name">>) =>
  pipe(
    Array.fromIterable(channels),
    Array.sort(CHANNEL_NAME_ORDER),
    Array.map(({ id, name }): SearchEntry => ({ id, name: name.toLowerCase() })),
  );

export const searchChannelIds = (index: readonly SearchEntry[], query: string) => {
  const needle = normalizeSearchQuery(query);

  if (needle.length === 0) return [];

  const [anywhere, prefixed] = Array.partition(
    Array.filter(index, ({ name }) => name.includes(needle)),
    ({ name }) => name.startsWith(needle),
  );

  return Array.map(Array.appendAll(prefixed, anywhere), ({ id }) => id);
};
