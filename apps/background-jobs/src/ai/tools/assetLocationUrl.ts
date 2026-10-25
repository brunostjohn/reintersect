import type { AccessibleAsset } from "#assets/accessibleAsset";
import { PrismaService } from "@reintersect/database";
import {
  getAgentConversationPermalink,
  getChatMessagePermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Match, Option, pipe } from "effect";
import { isChatMessage, MESSAGE_LINK_SELECT } from "#ai/tools/conversationReplies";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const assetLocationUrl = Effect.fn("ai.ViewAsset.assetUrl")(function* (
  asset: AccessibleAsset,
) {
  const db = yield* PrismaService;

  return yield* Match.value(asset).pipe(
    Match.when({ uploadLocation: "Post", locationId: Match.string }, ({ locationId }) =>
      db.teamMessageBoardPost
        .findUnique({
          where: { id: locationId },
          select: { id: true, team: { select: { slug: true } } },
        })
        .pipe(
          Effect.map((post) =>
            post === null
              ? appUrl
              : getConversationPermalink({
                  origin: appUrl,
                  postId: post.id,
                  teamSlug: post.team.slug,
                }),
          ),
        ),
    ),
    Match.when({ uploadLocation: "Comment", locationId: Match.string }, ({ locationId }) =>
      db.teamMessageBoardPostComment
        .findUnique({
          where: { ...PUBLISHED_COMMENT, id: locationId },
          select: {
            ...MESSAGE_LINK_SELECT,
            team: { select: { slug: true } },
            post: { select: { id: true, team: { select: { slug: true } } } },
          },
        })
        .pipe(
          Effect.map((message) =>
            pipe(
              Option.fromNullable(message),
              Option.flatMap((found) =>
                isChatMessage(found)
                  ? Option.map(Option.fromNullable(found.team ?? found.post?.team), ({ slug }) =>
                      getChatMessagePermalink({
                        origin: appUrl,
                        teamSlug: slug,
                        messageId: found.id,
                      }),
                    )
                  : Option.map(Option.fromNullable(found.post), (post) =>
                      getReplyPermalink({
                        origin: appUrl,
                        parentReplyId: found.repliesToId,
                        postId: post.id,
                        replyId: found.id,
                        teamSlug: post.team.slug,
                      }),
                    ),
              ),
              Option.getOrElse(() => appUrl),
            ),
          ),
        ),
    ),
    Match.when({ agentConversationId: Match.string }, ({ agentConversationId }) =>
      Effect.succeed(
        getAgentConversationPermalink({ origin: appUrl, conversationId: agentConversationId }),
      ),
    ),
    Match.orElse(() => Effect.succeed(appUrl)),
  );
});
