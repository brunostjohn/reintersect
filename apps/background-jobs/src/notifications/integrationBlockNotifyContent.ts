import type { Prisma } from "@reintersect/database";
import type { NotificationKey } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import {
  getChatMessagePermalink,
  getConversationPermalink,
  getMessagePermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import {
  INTEGRATION_BLOCK_NOTIFY_SCOPE,
  LIVE_APP_INSTALL_STATUSES,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { notificationExcerpt } from "#notifications/notificationExcerpt";
import { NotificationKeys } from "#notifications/utils";

const NOTIFY_SUMMARY_MAX_LENGTH = 120;

export const INTEGRATION_BLOCK_NOTIFY_WORKFLOW = "integration-block-notify";

const NOTIFYING_BLOCK_SELECT = {
  id: true,
  teamId: true,
  postId: true,
  commentId: true,
  messageId: true,
  summary: true,
  app: { select: { id: true, name: true, iconAssetId: true } },
  team: { select: { slug: true } },
  comment: { select: { repliesToId: true, streamEntry: { select: { id: true } } } },
  message: { select: { fromMemberId: true, toMemberId: true } },
} satisfies Prisma.IntegrationBlockSelect;

export const loadNotifyingBlock = Effect.fn("IntegrationBlockNotifyNotification.loadBlock")(
  function* (blockId: string) {
    const db = yield* PrismaService;

    const block = yield* db.integrationBlock.findFirst({
      where: {
        id: blockId,
        removedAt: null,
        app: { archivedAt: null },
        install: {
          status: { in: [...LIVE_APP_INSTALL_STATUSES] },
          scopes: { has: INTEGRATION_BLOCK_NOTIFY_SCOPE },
        },
      },
      select: NOTIFYING_BLOCK_SELECT,
    });

    return Option.fromNullable(block);
  },
);

export type NotifyingBlock = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadNotifyingBlock>>
>;

export const dmPartnerOf = (
  message: { readonly fromMemberId: string; readonly toMemberId: string },
  memberId: string,
) => (message.fromMemberId === memberId ? message.toMemberId : message.fromMemberId);

interface HostDestination {
  readonly redirectUrl: string;
  readonly tags: string[];
  readonly deleteKeys: NotificationKey[];
  readonly readKeys: NotificationKey[];
  readonly data: {
    readonly circleId?: string;
    readonly postId?: string | null;
    readonly replyId?: string;
    readonly messageId?: string;
    readonly partnerMemberId?: string;
  };
}

const circleKeys = (teamId: string, postId: string) => [
  NotificationKeys.team(teamId),
  NotificationKeys.post(postId),
];

const CIRCLE_TAGS = ["circles", "posts", "apps"];

const CHAT_TAGS = ["circles", "chat", "apps"];

const hostDestination = (block: NotifyingBlock, memberId: string) =>
  Match.value(block).pipe(
    Match.when({ message: Match.defined, messageId: Match.string }, ({ message, messageId }) => {
      const partnerId = dmPartnerOf(message, memberId);

      return Option.some<HostDestination>({
        redirectUrl: getMessagePermalink({ origin: appUrl, personId: partnerId, messageId }),
        tags: ["messages", "apps"],
        deleteKeys: [],
        readKeys: [NotificationKeys.conversation(partnerId)],
        data: { messageId, partnerMemberId: partnerId },
      });
    }),
    Match.when(
      {
        teamId: Match.string,
        team: Match.defined,
        commentId: Match.string,
        comment: { streamEntry: Match.defined },
      },
      ({ teamId, team, commentId, postId }) => {
        const filedKeys = Option.toArray(
          Option.map(Option.fromNullable(postId), NotificationKeys.post),
        );

        return Option.some<HostDestination>({
          redirectUrl: getChatMessagePermalink({
            origin: appUrl,
            teamSlug: team.slug,
            messageId: commentId,
          }),
          tags: CHAT_TAGS,
          deleteKeys: [
            NotificationKeys.team(teamId),
            ...filedKeys,
            NotificationKeys.reply(commentId),
          ],
          readKeys: [NotificationKeys.chatMessage(commentId), ...filedKeys],
          data: { circleId: teamId, postId, messageId: commentId },
        });
      },
    ),
    Match.when(
      { postId: Match.string, teamId: Match.string, team: Match.defined, commentId: Match.string },
      ({ postId, teamId, team, commentId, comment }) =>
        Option.some<HostDestination>({
          redirectUrl: getReplyPermalink({
            origin: appUrl,
            postId,
            replyId: commentId,
            parentReplyId: comment?.repliesToId,
            teamSlug: team.slug,
          }),
          tags: CIRCLE_TAGS,
          deleteKeys: [...circleKeys(teamId, postId), NotificationKeys.reply(commentId)],
          readKeys: [NotificationKeys.post(postId)],
          data: { circleId: teamId, postId, replyId: commentId },
        }),
    ),
    Match.when(
      { postId: Match.string, teamId: Match.string, team: Match.defined },
      ({ postId, teamId, team }) =>
        Option.some<HostDestination>({
          redirectUrl: getConversationPermalink({ origin: appUrl, postId, teamSlug: team.slug }),
          tags: CIRCLE_TAGS,
          deleteKeys: circleKeys(teamId, postId),
          readKeys: [NotificationKeys.post(postId)],
          data: { circleId: teamId, postId },
        }),
    ),
    Match.orElse(() => Option.none<HostDestination>()),
  );

interface BlockNotificationContentOptions {
  readonly block: NotifyingBlock;
  readonly memberId: string;
  readonly text: string;
  readonly notifyId: string;
}

export const blockNotificationContent = ({
  block,
  memberId,
  text,
  notifyId,
}: BlockNotificationContentOptions) =>
  Option.map(hostDestination(block, memberId), ({ data, ...destination }) => ({
    ...destination,
    deduplicationKey: `${INTEGRATION_BLOCK_NOTIFY_WORKFLOW}:${notifyId}`,
    subject: m.integration_blocks_notification_subject({
      app: block.app.name,
      summary: notificationExcerpt(block.summary, NOTIFY_SUMMARY_MAX_LENGTH),
    }),
    body: text.trim(),
    data: {
      workflow: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
      blockId: block.id,
      appId: block.app.id,
      appName: block.app.name,
      appIconAssetId: block.app.iconAssetId,
      ...data,
    },
  }));

export const loadNotifyingInstall = Effect.fn("IntegrationBlockNotifyNotification.loadInstall")(
  function* (installId: string) {
    const db = yield* PrismaService;

    const install = yield* db.appInstall.findFirst({
      where: {
        id: installId,
        status: { in: [...LIVE_APP_INSTALL_STATUSES] },
        scopes: { has: INTEGRATION_BLOCK_NOTIFY_SCOPE },
        app: { archivedAt: null },
      },
      select: {
        organizationId: true,
        app: { select: { id: true, name: true, iconAssetId: true } },
      },
    });

    return Option.fromNullable(install);
  },
);

export type NotifyingInstall = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadNotifyingInstall>>
>;

interface AppNotificationContentOptions {
  readonly install: NotifyingInstall;
  readonly text: string;
  readonly link: Option.Option<string>;
  readonly notifyId: string;
}

export const appNotificationContent = ({
  install,
  text,
  link,
  notifyId,
}: AppNotificationContentOptions) => ({
  deduplicationKey: `${INTEGRATION_BLOCK_NOTIFY_WORKFLOW}:${notifyId}`,
  subject: install.app.name,
  body: text.trim(),
  redirectUrl: Option.getOrUndefined(link),
  tags: ["apps"],
  deleteKeys: [],
  readKeys: [],
  data: {
    workflow: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
    appId: install.app.id,
    appName: install.app.name,
    appIconAssetId: install.app.iconAssetId,
    ...Option.match(link, { onNone: () => ({}), onSome: (url) => ({ link: url }) }),
  },
});
