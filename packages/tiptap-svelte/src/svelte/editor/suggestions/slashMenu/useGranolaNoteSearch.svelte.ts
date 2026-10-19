import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorResourceRow } from "#svelte/nodes/externalReference/connectorRow.ts";
import type { GranolaAttendeePerson } from "#svelte/nodes/externalReference/granolaAttendees.ts";
import { referenceDetailsOfRecord, targetOfConnectorResource } from "@reintersect/effect/schema";
import { ExternalReferenceAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { Array, Option, Schema } from "effect";
import { Debounced } from "runed";
import { connectorRecordOfRow } from "#svelte/nodes/externalReference/connectorRow.ts";
import { granolaAttendeePeople } from "#svelte/nodes/externalReference/granolaAttendees.ts";
import { referenceDateLabel } from "#svelte/nodes/externalReference/referenceFormats.ts";
import { rankByFrecency } from "./referenceFrecency";

export const GRANOLA_SEARCH_LIMIT = 20;
export const GRANOLA_SEARCH_DEBOUNCE_MS = 150;

const GRANOLA_SEARCH_TTL = "1m";

const GRANOLA_FOLDER_LIMIT = 2;

export interface GranolaNoteMeta {
  readonly date: string | undefined;
  readonly folders: readonly string[];
  readonly folderExtra: number;
  readonly people: readonly GranolaAttendeePerson[];
}

export interface GranolaNoteResult {
  readonly attrs: ExternalReferenceAttrs;
  readonly externalRef: string;
  readonly title: string;
  readonly meta: GranolaNoteMeta;
}

interface UseGranolaNoteSearchOptions {
  query: () => string;
  scope: () => string;
}

const granolaReferenceId = (note: GranolaNoteResult) => note.externalRef;

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const noteMeta = (row: ConnectorResourceRow): GranolaNoteMeta => {
  const details = Option.getOrUndefined(referenceDetailsOfRecord(connectorRecordOfRow(row)));
  const granola = details?.provider === "granola" ? details : undefined;
  const started =
    granola?.startedAt ??
    (row.externalCreatedAt === null ? undefined : new Date(row.externalCreatedAt).toISOString());
  const folders = (granola?.folderNames ?? []).filter((folder) => folder.trim() !== "");

  return {
    date: referenceDateLabel(started),
    folders: folders.slice(0, GRANOLA_FOLDER_LIMIT),
    folderExtra: Math.max(folders.length - GRANOLA_FOLDER_LIMIT, 0),
    people: granolaAttendeePeople(granola?.attendees),
  };
};

const noteResult = (row: ConnectorResourceRow): Option.Option<GranolaNoteResult> =>
  Option.flatMap(
    targetOfConnectorResource({
      provider: row.provider,
      externalRef: row.externalRef,
      url: row.url,
    }),
    (target) =>
      Option.map(
        decodeAttrs({
          provider: target.provider,
          identifier: target.identifier,
          url: target.url,
          title: row.title,
        }),
        (attrs) => ({
          attrs,
          externalRef: row.externalRef,
          title: row.title,
          meta: noteMeta(row),
        }),
      ),
  );

export const useGranolaNoteSearch = (options: UseGranolaNoteSearchOptions) => {
  const normalizedQuery = $derived(options.query().trim());
  const debounced = new Debounced(() => normalizedQuery, GRANOLA_SEARCH_DEBOUNCE_MS);
  const search = useZeroQuery(
    () =>
      queries.connectorResources.search({
        provider: "Granola",
        query: debounced.current,
        limit: GRANOLA_SEARCH_LIMIT,
      }),
    { ttl: GRANOLA_SEARCH_TTL },
  );
  const rows = $derived((search.current ?? []) as readonly ConnectorResourceRow[]);
  const notes = $derived(
    rankByFrecency({
      provider: "granola",
      scope: options.scope(),
      term: normalizedQuery,
      items: Array.dedupeWith(
        Array.filterMap(rows, noteResult),
        (left, right) => left.attrs.identifier === right.attrs.identifier,
      ),
      idOf: granolaReferenceId,
    }),
  );
  const mismatchedQuery = $derived(normalizedQuery !== debounced.current);

  return {
    get current() {
      return {
        normalizedQuery,
        mismatchedQuery,
        notes: mismatchedQuery ? [] : notes,
        waiting: mismatchedQuery || (!search.complete && notes.length === 0),
      };
    },
  };
};
