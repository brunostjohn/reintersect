import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import {
  AssetPartKindSchema,
  type AssetPartsIndexDocument,
  EMBEDDER_NAME_BY_INDEX,
} from "@reintersect/effect/types";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Option, Order, pipe, Schema } from "effect";
import { assetPartKind, partNumber } from "#ai/tools/assetParts";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import {
  ASSET_ID_DESCRIPTION,
  AssetNotFoundError,
  loadAccessibleAsset,
} from "#assets/accessibleAsset";
import { SegmentPartMeta } from "#assets/partMeta";
import { ASSET_PARTS_INDEXED_MAX } from "#jobs/meilisearch/assetPartDocuments";

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;
const QUERY_MAX_LENGTH = 200;
const HYBRID_SEMANTIC_RATIO = 0.5;
const RANKING_SCORE_THRESHOLD = 0.3;
const EXCERPT_WORDS = 60;
const EXCERPT_CONTEXT_CHARS = 150;

const QUERY_DESCRIPTION =
  "What to look for in the file: a phrase, a figure, a name, or a short description of the passage.";

const NO_MATCH_NOTE =
  "Nothing in this file matched. Try other words, or open its outline with ViewAsset.";

export const FindInAsset = Tool.make("FindInAsset", {
  parameters: {
    assetId: Schema.propertySignature(EntityId).annotations({ description: ASSET_ID_DESCRIPTION }),
    query: Schema.propertySignature(
      Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(QUERY_MAX_LENGTH)),
    ).annotations({ description: QUERY_DESCRIPTION }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, MAX_LIMIT))).annotations({
      description: `How many places to return, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
    }),
  },
  description:
    "Find where something appears inside one long attachment: the pages, sheets, slides, sections, or video transcript moments that best match a query, each with a short excerpt. Use it after ViewAsset returned an outline and you need a passage you cannot place from the outline, then open the matching part with ViewAsset.",
  dependencies: [CurrentUser, PrismaService, MeilisearchService],
  success: Schema.Struct({
    fileName: Schema.String,
    results: Schema.Array(
      Schema.Struct({
        kind: AssetPartKindSchema,
        number: Schema.Int,
        label: Schema.String,
        excerpt: Schema.String,
        startMs: Schema.optional(Schema.Int).annotations({
          description:
            "For a video transcript moment, where it starts in milliseconds. Its label is the same time as m:ss.",
        }),
      }),
    ),
    note: Schema.optional(Schema.String),
  }),
  failure: Schema.Union(AssetNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Find in attachment")
  .annotate(InvocationStatus, {
    invoking: "Searching an attachment",
    invoked: "Searched an attachment",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface PartSearchOptions {
  readonly fileUploadId: string;
  readonly limit: number;
  readonly query: string;
}

const indexedMatches = Effect.fn("ai.FindInAsset.index")(function* ({
  fileUploadId,
  limit,
  query,
}: PartSearchOptions) {
  const meilisearch = yield* MeilisearchService;

  return yield* meilisearch
    .multiSearch<AssetPartsIndexDocument>({
      queries: [
        {
          indexUid: "assetParts",
          q: query,
          filter: `fileUploadId = ${JSON.stringify(fileUploadId)}`,
          limit,
          hybrid: {
            embedder: EMBEDDER_NAME_BY_INDEX.assetParts,
            semanticRatio: HYBRID_SEMANTIC_RATIO,
          },
          rankingScoreThreshold: RANKING_SCORE_THRESHOLD,
          attributesToRetrieve: ["kind", "number", "label", "text", "startMs"],
          attributesToCrop: ["text"],
          cropLength: EXCERPT_WORDS,
        },
      ],
    })
    .pipe(
      Effect.map(({ results }) =>
        pipe(
          Array.flatMap(results, ({ hits }) => hits),
          Array.map((hit) => ({
            kind: hit.kind,
            number: hit.number,
            label: hit.label,
            excerpt: hit._formatted?.text ?? hit.text.slice(0, EXCERPT_CONTEXT_CHARS * 2),
            ...(hit.kind === "segment" && hit.startMs !== undefined && { startMs: hit.startMs }),
          })),
        ),
      ),
      Effect.catchTag("MeilisearchError", (error) =>
        Effect.logWarning("Attachment part search failed, falling back to Postgres", {
          cause: error,
          fileUploadId,
        }).pipe(Effect.as(Array.empty())),
      ),
    );
});

const excerptAround = (text: string, query: string) => {
  const at = Math.max(0, text.toLowerCase().indexOf(query.toLowerCase()));
  const start = Math.max(0, at - EXCERPT_CONTEXT_CHARS);
  const end = Math.min(text.length, at + query.length + EXCERPT_CONTEXT_CHARS);

  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
};

interface StoredSearchOptions extends PartSearchOptions {
  readonly fromIndex: number;
}

const storedMatches = Effect.fn("ai.FindInAsset.stored")(function* ({
  fileUploadId,
  fromIndex,
  limit,
  query,
}: StoredSearchOptions) {
  const db = yield* PrismaService;

  const parts = yield* db.fileUploadPart.findMany({
    where: {
      fileUploadId,
      index: { gte: fromIndex },
      text: { contains: query, mode: "insensitive" },
    },
    orderBy: { index: "asc" },
    take: limit,
    select: { kind: true, index: true, label: true, meta: true, text: true },
  });

  return Array.map(parts, (part) => ({
    kind: assetPartKind(part.kind),
    number: partNumber(part),
    label: part.label,
    excerpt: excerptAround(part.text, query),
    ...pipe(
      Option.some(part.meta),
      Option.filter(() => part.kind === "Segment"),
      Option.flatMap(Schema.decodeUnknownOption(SegmentPartMeta)),
      Option.match({ onNone: () => ({}), onSome: ({ startMs }) => ({ startMs }) }),
    ),
  }));
});

interface PartMatch {
  readonly kind: typeof AssetPartKindSchema.Type;
  readonly number: number;
  readonly label: string;
  readonly excerpt: string;
  readonly startMs?: number;
}

interface MergedMatchesOptions {
  readonly indexed: ReadonlyArray<PartMatch>;
  readonly limit: number;
  readonly stored: ReadonlyArray<PartMatch>;
}

const byPartNumber = Order.mapInput(Order.number, ({ number }: PartMatch) => number);

const mergedMatches = ({ indexed, limit, stored }: MergedMatchesOptions) =>
  pipe(
    Array.makeBy(Math.max(indexed.length, stored.length), (at) =>
      Array.getSomes([Array.get(indexed, at), Array.get(stored, at)]),
    ),
    Array.flatten,
    Array.dedupeWith((left, right) => left.number === right.number),
    Array.take(limit),
    Array.sort(byPartNumber),
  );

export const FindInAssetLive = Effect.fn("ai.FindInAssetLive")(function* ({
  assetId,
  limit,
  query,
}: Tool.Parameters<typeof FindInAsset>): EffectToolFn<typeof FindInAsset> {
  const asset = yield* loadAccessibleAsset(assetId);

  const search = { fileUploadId: asset.id, limit: limit ?? DEFAULT_LIMIT, query };
  const indexed = yield* indexedMatches(search);
  const fromIndex = Array.isNonEmptyReadonlyArray(indexed) ? ASSET_PARTS_INDEXED_MAX : 0;
  const stored = yield* withSafeToolFailure(storedMatches({ ...search, fromIndex }));
  const matches = mergedMatches({ indexed, limit: search.limit, stored });

  yield* Effect.annotateCurrentSpan({
    "asset.find.indexed": indexed.length,
    "asset.find.stored": stored.length,
    "asset.find.results": matches.length,
  });

  return {
    fileName: asset.fileName,
    results: Array.map(matches, (match) => ({
      ...match,
      excerpt: neutralizeSystemMetadataSentinel(match.excerpt),
    })),
    ...(matches.length === 0 && { note: NO_MATCH_NOTE }),
  };
});
