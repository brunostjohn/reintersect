import type { QuoteConversationSource } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { hasActiveTeamMemberBySession, inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Array, Effect, Match, Option, Schema } from "effect";

interface ConnectedQuoteSourceOptions {
  readonly source: QuoteConversationSource;
  readonly ctx: SessionCtx;
}

const CONNECTED_QUOTE_SOURCE_SQL = `
  SELECT CASE WHEN $3::text = 'post' THEN replica."postId" ELSE replica."commentId" END AS "id"
  FROM "ConnectReplica" AS replica
  JOIN "TeamConnectionPeer" AS peer ON peer."id" = replica."peerId"
  JOIN "ConnectObject" AS connected ON connected."id" = replica."objectId"
  WHERE replica."state" = 'live'
    AND peer."organizationId" = $2
    AND connected."retractedAt" IS NULL
    AND (
      ($3::text = 'post' AND connected."kind" = 'post')
      OR ($3::text = 'reply' AND connected."kind" IN ('reply', 'message'))
    )
    AND (
      connected."originRowId" = $1
      OR EXISTS (
        SELECT 1 FROM "ConnectReplica" AS sibling
        WHERE sibling."objectId" = connected."id"
          AND CASE WHEN $3::text = 'post' THEN sibling."postId" ELSE sibling."commentId" END = $1
      )
    )
`;

const decodeSourceId = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

export const loadConnectedQuoteSource = Effect.fn("connect.loadQuoteSource")(function* ({
  source,
  ctx,
}: ConnectedQuoteSourceOptions) {
  const db = yield* ServerDbTransaction;
  const tx = yield* TransactionService;

  const candidates = yield* db.query(CONNECTED_QUOTE_SOURCE_SQL, [
    source.id,
    ctx.orgId,
    source.kind,
  ]);
  const ids = Array.filterMap(candidates, (candidate) =>
    Option.map(decodeSourceId(candidate), ({ id }) => id),
  );

  if (!Array.isNonEmptyReadonlyArray(ids)) return Option.none();

  const row = yield* Match.value(source.kind).pipe(
    Match.when("post", () =>
      tx.run(
        inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost)
          .where("id", "IN", ids)
          .whereExists("team", (team) => team.where("orgId", "=", ctx.orgId))
          .one(),
      ),
    ),
    Match.when("reply", () =>
      tx.run(
        builder.teamMessageBoardPostComment
          .where("id", "IN", ids)
          .where("internal", "=", false)
          .where(({ or, exists }) =>
            or(
              exists("post", (post) =>
                inAccessibleTeamBySession(ctx)(post).whereExists("team", (team) =>
                  team.where("orgId", "=", ctx.orgId),
                ),
              ),
              exists("team", (team) =>
                hasActiveTeamMemberBySession(ctx)(team.where("orgId", "=", ctx.orgId)),
              ),
            ),
          )
          .one(),
      ),
    ),
    Match.exhaustive,
  );

  return Option.map(Option.fromNullable(row), ({ id, content }) => ({
    source: { ...source, id },
    content: content as JSONContent,
  }));
});
