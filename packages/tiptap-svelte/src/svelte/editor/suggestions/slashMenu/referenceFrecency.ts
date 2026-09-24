import type { ExternalReferenceProvider } from "#svelte/nodes/externalReference/types.ts";
import type { GithubSearchRow } from "./githubSearchRows";
import { externalRefOfTarget } from "@reintersect/effect/schema";
import Frecency from "@reintersect/frecency";

interface ReferenceCandidate<Item> {
  readonly id: string;
  readonly item: Item;
}

export interface RankByFrecencyParams<Item> {
  readonly provider: ExternalReferenceProvider;
  readonly scope: string;
  readonly term: string;
  readonly items: readonly Item[];
  readonly idOf: (item: Item) => string;
}

export interface RecordReferencePickParams {
  readonly provider: ExternalReferenceProvider;
  readonly scope: string;
  readonly term: string;
  readonly externalRef: string;
}

const stores = new Map<string, Frecency | null>();

const storeKey = (provider: ExternalReferenceProvider, scope: string) =>
  `external-reference:${provider}:${scope}`;

const storeFor = (provider: ExternalReferenceProvider, scope: string) => {
  const key = storeKey(provider, scope);
  const cached = stores.get(key);
  if (cached !== undefined) return cached;

  try {
    const store = new Frecency({ key, idAttribute: "id" });
    stores.set(key, store);

    return store;
  } catch {
    stores.set(key, null);

    return null;
  }
};

const searchQueryOf = (term: string) => {
  const trimmed = term.trim();

  return trimmed === "" ? undefined : trimmed;
};

export const githubReferenceId = (row: GithubSearchRow) => externalRefOfTarget(row.target);

export const linearReferenceId = (issue: { readonly identifier: string }) =>
  externalRefOfTarget({ provider: "linear", kind: "issue", identifier: issue.identifier });

export const rankByFrecency = <Item>({
  idOf,
  items,
  provider,
  scope,
  term,
}: RankByFrecencyParams<Item>): readonly Item[] => {
  const store = storeFor(provider, scope);
  if (store === null || items.length === 0) return items;

  try {
    return store
      .sort<ReferenceCandidate<Item>>({
        items: items.map((item) => ({ id: idOf(item), item })),
        searchQuery: searchQueryOf(term),
      })
      .map((candidate) => candidate.item);
  } catch {
    stores.set(storeKey(provider, scope), null);

    return items;
  }
};

export const recordReferencePick = ({
  externalRef,
  provider,
  scope,
  term,
}: RecordReferencePickParams): void => {
  const store = storeFor(provider, scope);
  if (store === null) return;

  try {
    store.save({ searchQuery: searchQueryOf(term), selectedId: externalRef });
  } catch {
    stores.set(storeKey(provider, scope), null);
  }
};
