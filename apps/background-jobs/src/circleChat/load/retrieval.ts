import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import { modelText } from "@reintersect/chat-structuring/contract";
import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX, type PostsIndexDocument } from "@reintersect/effect/types";
import { Array, Effect, Option, pipe } from "effect";

const HYBRID_SEMANTIC_RATIO = 0.85;

const SEARCHED_ATTRIBUTES = ["titleWithoutMarkdown", "betterTitle", "summaryWithoutMarkdown"];

export interface DormantQuery {
  readonly messageId: string;
  readonly text: string;
}

export interface DormantSearchRequest {
  readonly teamId: string;
  readonly queries: ReadonlyArray<DormantQuery>;
  readonly limit: number;
}

export interface DormantHit {
  readonly messageId: string;
  readonly postId: string;
  readonly score: number;
}

export const dormantQueries = (targets: ReadonlyArray<ChatMessage>) =>
  Array.filterMap(targets, (message) =>
    Option.liftPredicate(
      { messageId: message.id, text: modelText(message).trim() },
      ({ text }) => text !== "",
    ),
  );

export class DormantCardSearch extends Effect.Service<DormantCardSearch>()(
  "@reintersect/background-jobs/circleChat/DormantCardSearch",
  {
    effect: Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      return {
        search: Effect.fn("circleChat.dormant.search")(function* ({
          teamId,
          queries,
          limit,
        }: DormantSearchRequest) {
          if (!Array.isNonEmptyReadonlyArray(queries)) return Array.empty<DormantHit>();

          const filter = `teamId = ${JSON.stringify(teamId)}`;

          return yield* meilisearch
            .multiSearch<PostsIndexDocument>({
              queries: Array.map(queries, ({ text }) => ({
                indexUid: "posts",
                q: text,
                filter,
                limit,
                attributesToSearchOn: SEARCHED_ATTRIBUTES,
                attributesToRetrieve: ["id"],
                showRankingScore: true,
                hybrid: {
                  embedder: EMBEDDER_NAME_BY_INDEX.posts,
                  semanticRatio: HYBRID_SEMANTIC_RATIO,
                },
              })),
            })
            .pipe(
              Effect.map(({ results }) =>
                pipe(
                  Array.zip(queries, Array.fromIterable(results)),
                  Array.flatMap(([query, result]) =>
                    Array.map(result.hits, (hit) => ({
                      messageId: query.messageId,
                      postId: hit.id,
                      score: hit._rankingScore ?? 0,
                    })),
                  ),
                ),
              ),
              Effect.catchTag("MeilisearchError", (error) =>
                Effect.logWarning("Dormant card search failed; placing with live cards only", {
                  teamId,
                  error: error._tag,
                }).pipe(Effect.as(Array.empty<DormantHit>())),
              ),
            );
        }),
      };
    }),
  },
) {}
