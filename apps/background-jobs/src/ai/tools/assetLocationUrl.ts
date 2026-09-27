import type { AccessibleAsset } from "#assets/accessibleAsset";
import { PrismaService } from "@reintersect/database";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Match } from "effect";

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
          where: { id: locationId },
          select: {
            id: true,
            postId: true,
            repliesToId: true,
            post: { select: { team: { select: { slug: true } } } },
          },
        })
        .pipe(
          Effect.map((reply) =>
            reply === null
              ? appUrl
              : getReplyPermalink({
                  origin: appUrl,
                  parentReplyId: reply.repliesToId,
                  postId: reply.postId,
                  replyId: reply.id,
                  teamSlug: reply.post.team.slug,
                }),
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
