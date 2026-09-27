import type { Hit } from "meilisearch";
import type { CirclesById } from "./hitAdapters";
import type { FileSearchResult, SearchResult } from "./types";
import { m } from "@reintersect/copy/messages";
import { AssetPartKindSchema, filePreviewKind } from "@reintersect/effect/types";
import { Array, Option, Schema } from "effect";
import { resultKey } from "./types";

const MeiliAssetPart = Schema.Struct({
  fileUploadId: Schema.String,
  kind: AssetPartKindSchema,
  number: Schema.Number,
  label: Schema.String,
  startMs: Schema.optional(Schema.Number),
  fileName: Schema.String,
  mimeType: Schema.String,
  source: Schema.Literal("post", "reply", "agent_conversation"),
  teamId: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  commentId: Schema.optional(Schema.String),
  commentParentId: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
  _formatted: Schema.optional(Schema.Struct({ text: Schema.optional(Schema.String) })),
});

export const toAssetPart = (hit: Hit, circles: CirclesById | undefined) =>
  Schema.decodeUnknownOption(MeiliAssetPart)(hit).pipe(
    Option.map((part): FileSearchResult => {
      const circle = part.teamId ? circles?.get(part.teamId) : undefined;
      const excerpt = part._formatted?.text?.trim();

      return {
        key: resultKey("file", part.fileUploadId),
        kind: "file",
        id: part.fileUploadId,
        title: part.fileName,
        context:
          part.source === "agent_conversation"
            ? m.palette_agent_chat_context()
            : (circle?.name ?? ""),
        mimeType: part.mimeType,
        assetKind: part.kind === "segment" ? "video" : filePreviewKind(part),
        caption: null,
        postId: part.postId,
        commentId: part.commentId,
        commentParentId: part.commentParentId,
        conversationId: part.conversationId,
        circleSlug: circle?.slug,
        circleName: circle?.name,
        part: {
          kind: part.kind,
          number: part.number,
          label: part.label,
          ...(part.startMs !== undefined && { startMs: part.startMs }),
        },
        meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
        snippet: excerpt ? [{ text: excerpt, highlighted: false }] : undefined,
      };
    }),
  );

const mergeFileResult = (earlier: FileSearchResult, later: FileSearchResult): FileSearchResult => {
  const partSource = earlier.part ? earlier : later;
  const base = earlier.part && !later.part ? later : earlier;
  const scores = Array.filter(
    [earlier.meiliScore, later.meiliScore],
    (score) => score !== undefined,
  );

  return {
    ...base,
    ...(partSource.part && { part: partSource.part }),
    snippet: (partSource.part && partSource.snippet) || base.snippet,
    meiliScore: Array.isNonEmptyReadonlyArray(scores) ? Math.max(...scores) : undefined,
  };
};

export const mergeFileResults = (results: readonly SearchResult[]) =>
  Array.reduce(results, Array.empty<SearchResult>(), (merged, result) => {
    if (result.kind !== "file") return Array.append(merged, result);

    return Option.match(
      Array.findFirstIndex(merged, (entry) => entry.key === result.key),
      {
        onNone: () => Array.append(merged, result),
        onSome: (index) =>
          Array.modify(merged, index, (entry) =>
            entry.kind === "file" ? mergeFileResult(entry, result) : entry,
          ),
      },
    );
  });
