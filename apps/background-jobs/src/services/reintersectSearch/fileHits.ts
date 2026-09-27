import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type { ReintersectFilePartMatch } from "#services/reintersectSearch/types";
import { AssetPartKindSchema } from "@reintersect/effect/types";
import { Array, HashMap, Match, Option, pipe, Schema } from "effect";
import { excerpt } from "#services/reintersectSearch/format";

const ASSETS_INDEX = "assets";
const ASSET_PARTS_INDEX = "assetParts";

export const fileIdOfHit = (hit: IndexedSearchHit) =>
  Match.value(hit._federation.indexUid).pipe(
    Match.when(ASSETS_INDEX, () => Option.some(hit.id)),
    Match.when(ASSET_PARTS_INDEX, () => Option.fromNullable(hit.fileUploadId)),
    Match.orElse(() => Option.none<string>()),
  );

const sameFile = (left: IndexedSearchHit, right: IndexedSearchHit) =>
  Option.exists(fileIdOfHit(left), (id) => Option.contains(fileIdOfHit(right), id));

export const collapseFileHits = (hits: ReadonlyArray<IndexedSearchHit>) =>
  Array.dedupeWith(hits, sameFile);

export const fileIdsOfHits = (hits: ReadonlyArray<IndexedSearchHit>) =>
  Array.dedupe(Array.filterMap(hits, fileIdOfHit));

const partMatch = (hit: IndexedSearchHit): Option.Option<ReintersectFilePartMatch> =>
  Option.all({
    kind: Schema.decodeUnknownOption(AssetPartKindSchema)(hit.kind),
    label: Option.fromNullable(hit.label),
    number: Option.fromNullable(hit.number),
  }).pipe(
    Option.map((part) => ({
      ...part,
      excerpt: excerpt(hit._formatted?.text),
      ...(part.kind === "segment" && hit.startMs !== undefined && { startMs: hit.startMs }),
    })),
  );

export const bestPartsByFile = (hits: ReadonlyArray<IndexedSearchHit>) =>
  HashMap.fromIterable(
    pipe(
      hits,
      Array.filter((hit) => hit._federation.indexUid === ASSET_PARTS_INDEX),
      Array.dedupeWith(sameFile),
      Array.filterMap((hit) => Option.all([Option.fromNullable(hit.fileUploadId), partMatch(hit)])),
    ),
  );

export const partPage = (part: Option.Option<ReintersectFilePartMatch>) =>
  pipe(
    part,
    Option.filter(({ kind }) => kind === "page" || kind === "slide"),
    Option.map(({ number }) => number),
    Option.getOrUndefined,
  );

export const partStartMs = (part: Option.Option<ReintersectFilePartMatch>) =>
  Option.flatMapNullable(part, ({ startMs }) => startMs);
