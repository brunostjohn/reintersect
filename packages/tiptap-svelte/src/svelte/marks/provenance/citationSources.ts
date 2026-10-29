import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

export const CITATION_SOURCES_SHOWN = 8;

export const shownCitationSources = (sources: ReadonlyArray<ProvenanceSource>) =>
  Array.take(sources, CITATION_SOURCES_SHOWN);

export const prefetchedCitationSources = (sources: ReadonlyArray<ProvenanceSource>) =>
  pipe(
    shownCitationSources(sources),
    Array.filterMap((source) =>
      Option.fromNullable(source.kind === "resource" ? source.via : source),
    ),
    Array.dedupeWith((a, b) => a.kind === b.kind && a.ref === b.ref),
  );
