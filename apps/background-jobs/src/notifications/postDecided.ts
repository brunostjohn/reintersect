import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, pipe, Schema } from "effect";
import { postDecidedSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { conversationInChatCircle } from "#notifications/circleChat/circle";
import { NotificationKeys } from "#notifications/utils";

export const PostDecidedNotification = createNotification({
  id: "post-decided",
  activity: postDecidedSignals,
  payload: Schema.Struct({
    postId: Schema.String,
    decisionId: Schema.String,
  }),
  membersToNotify: Effect.fn("PostDecidedNotification.membersToNotify")(function* ({ postId }) {
    const db = yield* PrismaService;

    const joinsLoopDigest = yield* conversationInChatCircle(postId);

    if (joinsLoopDigest) return [];

    const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
      where: {
        postId,
        notificationPreference: "following",
        teamMember: { disabled: false, member: { deactivated: false } },
      },
      select: { teamMember: { select: { memberId: true } } },
    });

    return pipe(
      subscribers,
      Array.map(({ teamMember }) => teamMember.memberId),
      Array.dedupe,
    );
  }),
  create: Effect.fn("PostDecidedNotification.create")(function* ({ postId, decisionId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const decision = yield* db.teamMessageBoardPostDecision.findFirst({
      where: { id: decisionId, postId },
      include: {
        resolvedBy: { include: { user: true } },
        post: {
          include: {
            team: true,
            decisions: {
              where: { id: { not: decisionId } },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });

    if (decision === null || decision.post.currentDecisionId !== decisionId) return;

    const resolverName = decision.resolvedBy?.user.firstName?.trim() || "A member";
    const { team } = decision.post;
    const isUpdate = decision.post.decisions.length > 0;

    return {
      tags: ["circles", "posts", "decisions"],
      deleteKeys: [
        NotificationKeys.team(team.id),
        NotificationKeys.post(postId),
        NotificationKeys.decision(decisionId),
      ],
      readKeys: [NotificationKeys.post(postId)],
      subject: isUpdate
        ? `${resolverName} updated the decision in ${team.emoji}${team.name}.`
        : `${resolverName} resolved a conversation in ${team.emoji}${team.name}.`,
      body: decision.titleText,
      avatar: yield* getFileIfKey({
        key: decision.resolvedBy
          ? yield* notificationAvatarKey(decision.resolvedBy.user)
          : undefined,
      }),
      data: {
        circleId: team.id,
        circleName: team.name,
        circleEmoji: team.emoji,
        postId,
        workflow: "post-decided",
        tags: ["circles", "posts", "decisions"],
      },
      redirectUrl: getConversationPermalink({
        origin: appUrl,
        postId,
        teamSlug: team.slug,
      }),
    };
  }),
});
