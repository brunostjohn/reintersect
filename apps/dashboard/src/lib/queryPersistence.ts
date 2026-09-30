import { defaultShouldDehydrateQuery, type Query } from "@tanstack/svelte-query";

export const UNPERSISTED_QUERY_META = { persist: false } as const;

export const shouldPersistQuery = (query: Query) =>
  defaultShouldDehydrateQuery(query) && query.meta?.persist !== false;
