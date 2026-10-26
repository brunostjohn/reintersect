import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import {
  actorIdentity,
  appUrl,
  assert,
  profileName,
  userDisplayName,
} from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Array as EffectArray, Match, Option, Schema } from "effect";
import { newCirclePostSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import { actorNotificationAvatar } from "#notifications/avatarKey";
import { notificationExcerpt } from "#notifications/notificationExcerpt";
import { resolveNewPostRecipients } from "#notifications/postNotificationRecipients";
import {
  NotificationRelevanceScheduling,
  relevanceScoringEnabledForPost,
} from "#notifications/relevance";
import { NotificationKeys } from "#notifications/utils";
import { documentVoiceMemoHeadlines } from "#voiceMemos/headlines";

const PROMOTED_EXCERPT_LENGTH = 280;
const UNKNOWN_PROMOTER_NAME = "A member";

export const NewPostNotification = createNotification({
  id: "new-circle-post",
  activity: newCirclePostSignals,
  payload: Schema.Struct({
    excludedMemberIds: Schema.Array(Schema.String),
    postId: Schema.String,
    reason: Schema.optionalWith(Schema.Literal("created", "promoted"), {
      default: () => "created",
    }),
  }),
  membersToNotify: (payload, { actorId }) => resolveNewPostRecipients({ ...payload, actorId }),

  create: Effect.fn("NewPostNotification.create")(function* ({ postId, reason }) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: {
        id: postId,
      },
      include: {
        team: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        promotedByMember: {
          select: { user: { select: { firstName: true, lastName: true, name: true } } },
        },
      },
    });
    const author = actorIdentity(post.author);
    const avatar = yield* resolveActorAvatarUrl({
      avatar: yield* actorNotificationAvatar({
        avatar: author.avatar,
        imageTransformedAt: post.author.member?.user.imageTransformedAt ?? null,
      }),
      cdn: "apollo",
    });
    const circle = `${post.team.emoji}${post.team.name}`;

    const { subject, body } = yield* Match.value(reason).pipe(
      Match.when("created", () =>
        Effect.gen(function* () {
          yield* assert(post.aiGeneratedSummary, "Post has no summary!");

          return { subject: `New conversation in ${circle}.`, body: post.aiGeneratedSummary! };
        }),
      ),
      Match.when("promoted", () =>
        Effect.gen(function* () {
          const promoter = post.promotedByMember?.user;
          const promoterFirstName = profileName(
            { firstName: promoter?.firstName },
            userDisplayName(promoter, UNKNOWN_PROMOTER_NAME),
          );
          const title = yield* convertToPlainText("title", post.title);
          const voiceMemos = yield* documentVoiceMemoHeadlines({
            organizationId: post.team.orgId,
            documents: [post.content],
          });
          const content = yield* convertToPlainText("posts", post.content, {
            voiceMemos,
          });

          return {
            subject: `${promoterFirstName} moved "${title}" into ${circle}.`,
            body: post.aiGeneratedSummary ?? notificationExcerpt(content, PROMOTED_EXCERPT_LENGTH),
          };
        }),
      ),
      Match.exhaustive,
    );

    return {
      tags: ["circles", "posts"],
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      subject,
      body,
      avatar: Option.getOrUndefined(avatar),
      data: {
        appStreamId: post.appStreamId,
        circleId: post.team.id,
        circleName: post.team.name,
        circleEmoji: post.team.emoji,
        postId,
        reason,
        workflow: "new-circle-post",
        tags: ["circles", "posts"],
        actor: {
          id: post.author.id,
          firstName: author.firstName,
          lastName: post.author.member?.user.lastName ?? null,
        },
      },
      redirectUrl: getConversationPermalink({
        origin: appUrl,
        postId,
        teamSlug: post.team.slug,
      }),
    };
  }),

  afterCreate: Effect.fn("NewPostNotification.afterCreate")(function* (rows, { postId }) {
    const relevance = yield* NotificationRelevanceScheduling;

    const enabled = yield* relevanceScoringEnabledForPost(postId);

    if (!enabled) return;

    yield* relevance.schedule({
      notificationIds: EffectArray.map(rows, ({ id }) => id),
      postId,
      replyIds: [],
    });
  }),
});
