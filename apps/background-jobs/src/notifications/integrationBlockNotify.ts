import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { integrationBlockSignals } from "#activity/signals/apps";
import { createNotification } from "#lib/notifications/index";
import {
  appNotificationContent,
  blockNotificationContent,
  dmPartnerOf,
  INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
  loadNotifyingBlock,
  loadNotifyingInstall,
  type NotifyingBlock,
} from "#notifications/integrationBlockNotifyContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";

const directMessageRecipient = Effect.fn("IntegrationBlockNotifyNotification.dmRecipient")(
  function* (message: NonNullable<NotifyingBlock["message"]>, memberId: string) {
    const db = yield* PrismaService;

    if (message.fromMemberId !== memberId && message.toMemberId !== memberId) return [];

    const recipient = yield* db.member.findFirst({
      where: {
        id: memberId,
        deactivated: false,
        NOT: {
          toConversations: {
            some: {
              fromMemberId: dmPartnerOf(message, memberId),
              notificationsMutedAt: { not: null },
            },
          },
        },
      },
      select: { id: true },
    });

    return Option.match(Option.fromNullable(recipient), {
      onNone: () => [],
      onSome: ({ id }) => [id],
    });
  },
);

interface CircleRecipientOptions {
  readonly teamId: string;
  readonly postId: string | null;
  readonly threadId: string | null;
  readonly memberId: string;
}

const circleRecipient = Effect.fn("IntegrationBlockNotifyNotification.circleRecipient")(function* ({
  teamId,
  postId,
  threadId,
  memberId,
}: CircleRecipientOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const members = yield* db.teamMember.findMany({
    where: {
      AND: [
        activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        {
          teamId,
          memberId,
          NOT: {
            OR: [
              ...(postId === null
                ? []
                : [
                    {
                      postSubscriptions: {
                        some: { postId, notificationPreference: "muted" as const },
                      },
                    },
                  ]),
              ...(threadId === null
                ? []
                : [
                    {
                      teamMessageBoardPostCommentThreadSubscribers: {
                        some: { commentId: threadId, notificationsMuted: true },
                      },
                    },
                  ]),
            ],
          },
        },
      ],
    },
    select: { memberId: true },
  });

  return Array.map(members, (member) => member.memberId);
});

const HttpsLinkSchema = Schema.String.pipe(Schema.startsWith("https://"));

const blockRecipients = Effect.fn("IntegrationBlockNotifyNotification.blockRecipients")(function* (
  blockId: string,
  memberId: string,
) {
  const block = yield* loadNotifyingBlock(blockId);

  if (Option.isNone(block)) return [];

  return yield* Match.value(block.value).pipe(
    Match.when({ message: Match.defined }, ({ message }) =>
      directMessageRecipient(message, memberId),
    ),
    Match.when(
      { teamId: Match.string, commentId: Match.string },
      ({ teamId, postId, commentId, comment }) =>
        circleRecipient({ teamId, postId, threadId: comment?.repliesToId ?? commentId, memberId }),
    ),
    Match.when({ postId: Match.string, teamId: Match.string }, ({ postId, teamId }) =>
      circleRecipient({ teamId, postId, threadId: null, memberId }),
    ),
    Match.orElse(() => Effect.succeed([])),
  );
});

const installRecipients = Effect.fn("IntegrationBlockNotifyNotification.installRecipients")(
  function* (installId: Option.Option<string>, memberId: string) {
    const db = yield* PrismaService;

    const install = yield* Effect.transposeMapOption(installId, loadNotifyingInstall).pipe(
      Effect.map(Option.flatten),
    );

    if (Option.isNone(install)) return [];

    const member = yield* db.member.findFirst({
      where: { id: memberId, organizationId: install.value.organizationId, deactivated: false },
      select: { id: true },
    });

    return Option.match(Option.fromNullable(member), {
      onNone: () => [],
      onSome: ({ id }) => [id],
    });
  },
);

export const IntegrationBlockNotifyNotification = createNotification({
  id: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
  activity: integrationBlockSignals,
  payload: Schema.Struct({
    blockId: Schema.optional(Schema.String),
    installId: Schema.optional(Schema.String),
    memberId: Schema.String,
    text: Schema.String,
    link: Schema.optional(HttpsLinkSchema),
    notifyId: Schema.String,
  }),
  membersToNotify: Effect.fn("IntegrationBlockNotifyNotification.membersToNotify")(function* ({
    blockId,
    installId,
    memberId,
  }) {
    return yield* Option.match(Option.fromNullable(blockId), {
      onSome: (id) => blockRecipients(id, memberId),
      onNone: () => installRecipients(Option.fromNullable(installId), memberId),
    });
  }),
  create: Effect.fn("IntegrationBlockNotifyNotification.create")(function* ({
    blockId,
    installId,
    memberId,
    text,
    link,
    notifyId,
  }) {
    return yield* Option.match(Option.fromNullable(blockId), {
      onSome: (id) =>
        loadNotifyingBlock(id).pipe(
          Effect.map((block) =>
            Option.getOrUndefined(
              Option.flatMap(block, (loaded) =>
                blockNotificationContent({ block: loaded, memberId, text, notifyId }),
              ),
            ),
          ),
        ),
      onNone: () =>
        Effect.transposeMapOption(Option.fromNullable(installId), loadNotifyingInstall).pipe(
          Effect.map((install) =>
            Option.getOrUndefined(
              Option.map(Option.flatten(install), (loaded) =>
                appNotificationContent({
                  install: loaded,
                  text,
                  link: Option.fromNullable(link),
                  notifyId,
                }),
              ),
            ),
          ),
        ),
    });
  }),
});
