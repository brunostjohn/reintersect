import type { StoryGate } from "@reintersect/effect/schema";
import type { EvidenceSource } from "./types.ts";
import { Array, DateTime, HashMap, Option } from "effect";

export const createdAfter = (since: Option.Option<DateTime.Utc>) =>
  Option.match(since, {
    onNone: () => ({}),
    onSome: (at) => ({ createdAt: { gt: DateTime.toDate(at) } }),
  });

export const isAfterSince = (since: Option.Option<DateTime.Utc>, at: Date) =>
  Option.match(since, {
    onNone: () => true,
    onSome: (boundary) => at.getTime() > DateTime.toEpochMillis(boundary),
  });

export const provenanceGate = (gate: StoryGate | null) =>
  Option.match(Option.fromNullable(gate), {
    onNone: () => ({}),
    onSome: (value) => ({ gate: value }),
  });

export const commentProvenanceKind = (streamEntry: { readonly id: string } | null) =>
  streamEntry === null ? ("reply" as const) : ("chat_message" as const);

export const sourcesBy = (
  sources: ReadonlyArray<EvidenceSource>,
  idOf: (source: EvidenceSource) => string | null,
) =>
  HashMap.fromIterable(
    Array.filterMap(sources, (source) =>
      Option.map(Option.fromNullable(idOf(source)), (id) => [id, source] as const),
    ),
  );

export const keysOf = <A>(map: HashMap.HashMap<string, A>) => Array.fromIterable(HashMap.keys(map));
