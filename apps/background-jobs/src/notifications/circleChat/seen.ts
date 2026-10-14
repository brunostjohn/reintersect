import type { CreatedNotificationRow } from "#lib/notifications/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashSet, Option, pipe, Record } from "effect";
import { activityInstalled } from "#lib/notifications/activityGate";
import { removeActivityBySourceKeys } from "#lib/notifications/activityWriter";
import { queuePushNotificationDismissals } from "#lib/notifications/pushDismissals";
import { holdTeamMembers, teamMembersReadPastEntry } from "#notifications/circleChat/readWatermark";
import { chatMessageViewScope, conversationPaneViewerIds } from "#notifications/circleChat/viewers";

interface MessageRowsOptions {
  readonly rows: ReadonlyArray<CreatedNotificationRow>;
  readonly messageId: string;
}

const membersReadPastMessage = Effect.fn("circleChat.notifications.membersReadPastMessage")(
  function* ({ rows, messageId }: MessageRowsOptions) {
    const db = yield* PrismaService;

    const entry = yield* db.circleStreamEntry
      .findUnique({ where: { messageId }, select: { id: true, teamId: true } })
      .pipe(Effect.map(Option.fromNullable));
    if (Option.isNone(entry)) return HashSet.empty<string>();

    const teamMembers = yield* db.teamMember.findMany({
      where: {
        teamId: entry.value.teamId,
        memberId: { in: Array.map(rows, ({ memberId }) => memberId) },
      },
      select: { id: true },
    });
    if (Array.isEmptyReadonlyArray(teamMembers)) return HashSet.empty<string>();

    const readPast = yield* db.$transaction(
      Effect.gen(function* () {
        yield* holdTeamMembers(Array.map(teamMembers, ({ id }) => id));

        return yield* teamMembersReadPastEntry(entry.value);
      }),
    );

    return HashSet.fromIterable(Array.map(readPast, ({ memberId }) => memberId));
  },
);

const paneViewersOfMessage = Effect.fn("circleChat.notifications.paneViewersOfMessage")(function* (
  messageId: string,
) {
  const { panePostId } = yield* chatMessageViewScope(messageId);

  return yield* Option.match(panePostId, {
    onNone: () => Effect.succeed(HashSet.empty<string>()),
    onSome: conversationPaneViewerIds,
  });
});

const markSeen = Effect.fn("circleChat.notifications.markSeen")(function* (
  rows: ReadonlyArray<CreatedNotificationRow>,
) {
  if (Array.isEmptyReadonlyArray(rows)) return;

  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const ids = Array.map(rows, ({ id }) => id);
  const unread = yield* db.notification.findMany({
    where: { id: { in: ids }, isRead: false },
    select: { id: true, member: { select: { userId: true } } },
  });

  yield* db.notification.updateMany({
    where: { id: { in: Array.map(unread, ({ id }) => id) }, isRead: false },
    data: { isRead: true, readAt: new Date(now), activeEpisodeGroupId: null },
  });
  yield* removeActivityBySourceKeys({
    memberIds: Array.dedupe(Array.map(rows, ({ memberId }) => memberId)),
    sourceKeys: ids,
  }).pipe(Effect.whenEffect(activityInstalled));
  yield* Effect.forEach(
    pipe(
      unread,
      Array.groupBy(({ member }) => member.userId),
      Record.toEntries,
    ),
    ([userId, read]) =>
      queuePushNotificationDismissals(
        userId,
        Array.map(read, ({ id }) => id),
      ).pipe(
        Effect.catchAll(() =>
          Effect.logError("Failed to queue seen push notification dismissals", {
            notificationCount: read.length,
            userId,
          }),
        ),
      ),
    { discard: true },
  );
});

export const settleSeenChatMessageNotifications = Effect.fn(
  "circleChat.notifications.settleSeenMessage",
)(function* ({ rows, messageId }: MessageRowsOptions) {
  if (Array.isEmptyReadonlyArray(rows)) return;

  const paneViewers = yield* paneViewersOfMessage(messageId);
  const readPast = yield* membersReadPastMessage({ rows, messageId });
  const seen = HashSet.union(paneViewers, readPast);

  yield* markSeen(Array.filter(rows, ({ memberId }) => HashSet.has(seen, memberId)));
});

export const settlePaneViewedNotifications = Effect.fn("circleChat.notifications.settlePaneViewed")(
  function* ({ rows, messageId }: MessageRowsOptions) {
    if (Array.isEmptyReadonlyArray(rows)) return;

    const paneViewers = yield* paneViewersOfMessage(messageId);

    yield* markSeen(Array.filter(rows, ({ memberId }) => HashSet.has(paneViewers, memberId)));
  },
);
