import type { NotepadQueryState } from "./types";

export const isKnown = (query: NotepadQueryState) =>
  !query.stale && (query.complete || query.error !== undefined || query.incompleteWithData);

export const isFailed = (query: NotepadQueryState) => !query.stale && query.error !== undefined;
