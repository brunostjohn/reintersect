import { HttpApiBuilder } from "@effect/platform";
import { ReintersectApi } from "@reintersect/api";
import { CurrentReintersectApiPrincipal } from "@reintersect/api/server";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { postCountsSelect } from "@reintersect/database/turnState";
import { Effect, Option, pipe } from "effect";
import { loadAccessibleCircle, loadAccessibleConversation, requireCursor } from "#public/access";
import { toReintersectConversation, toReintersectConversationSummary } from "#public/dto";
import { internalError } from "#public/errors";
import {
  nextPageCursor,
  pageRows,
  prismaCursor,
  REINTERSECT_API_DEFAULT_PAGE_SIZE,
} from "#public/pagination";

export const ReintersectConversationsApiLive = HttpApiBuilder.group(
  ReintersectApi,
  "conversations",
  (handlers) =>
    handlers
      .handle(
        "list",
        Effect.fn("reintersectApi.conversations.list")(function* ({ path, urlParams }) {
          const principal = yield* CurrentReintersectApiPrincipal;
          const db = yield* PrismaService;

          const circle = yield* loadAccessibleCircle(path.slug, principal);
          const limit = urlParams.limit ?? REINTERSECT_API_DEFAULT_PAGE_SIZE;

          yield* pipe(
            Option.fromNullable(urlParams.cursor),
            Option.map((cursor) =>
              requireCursor(
                cursor,
                db.teamMessageBoardPost
                  .findFirst({
                    where: { id: cursor, teamId: circle.id },
                    select: { id: true },
                  })
                  .pipe(
                    Effect.catchTag("PrismaConnectionError", () =>
                      Effect.fail(internalError("The conversation cursor could not be validated.")),
                    ),
                  ),
              ),
            ),
            Effect.transposeOption,
            Effect.asVoid,
          );

          const rows = yield* db.teamMessageBoardPost
            .findMany({
              where: { teamId: circle.id },
              include: {
                author: { select: ACTOR_IDENTITY_SELECT },
                counts: postCountsSelect.counts,
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: limit + 1,
              ...prismaCursor(urlParams.cursor),
            })
            .pipe(
              Effect.catchTag("PrismaConnectionError", () =>
                Effect.fail(internalError("The conversations could not be loaded.")),
              ),
            );
          const items = yield* Effect.forEach(
            pageRows(rows, limit),
            toReintersectConversationSummary,
            { concurrency: 8 },
          );

          return { items, nextCursor: nextPageCursor(rows, limit) };
        }),
      )
      .handle(
        "get",
        Effect.fn("reintersectApi.conversations.get")(function* ({ path }) {
          const principal = yield* CurrentReintersectApiPrincipal;

          const conversation = yield* loadAccessibleConversation(path.conversationId, principal);

          return yield* toReintersectConversation(conversation);
        }),
      ),
);
