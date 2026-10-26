import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import type { ExpoPushMessage, ExpoPushTicket } from "@reintersect/effect/services";
import type { PushBadgeDefinition } from "#lib/notifications/badge";
import type { NotificationActor } from "#lib/notifications/types";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Expo, RedisClientService, redactExpoPushTokens } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Cause, Clock, Duration, Effect, Option, Schema } from "effect";
import { resolveBadgeCounts } from "#lib/notifications/badge";
import { captureSentNotification } from "#lib/notifications/notificationSent";
import { PushReceiptsQueue } from "#services/pushReceiptsQueue";

export interface PushableNotification
  extends Pick<NotificationDeliveryEncoded, "data" | "notificationType"> {
  readonly id: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly subject?: string | null | undefined;
  readonly body: string;
  readonly avatar?: string | null | undefined;
  readonly redirectUrl?: string | null | undefined;
  readonly actor?: NotificationActor | undefined;
}

interface AcceptedExpoNotificationsOptions {
  readonly notifications: readonly PushableNotification[];
  readonly messages: readonly ExpoPushMessage[];
  readonly tickets: readonly ExpoPushTicket[];
  readonly userIdByMemberId: ReadonlyMap<string, string>;
}

const captureAcceptedExpoNotifications = Effect.fn("notifications.captureAcceptedExpo")(function* ({
  notifications,
  messages,
  tickets,
  userIdByMemberId,
}: AcceptedExpoNotificationsOptions) {
  const acceptedIds = new Set(
    messages.flatMap((message, index) => {
      const notificationId = message.data?.notificationId;
      return tickets[index]?.status === "ok" && Schema.is(Schema.String)(notificationId)
        ? [notificationId]
        : [];
    }),
  );

  yield* Effect.forEach(
    notifications.filter(({ id }) => acceptedIds.has(id)),
    (delivery) => {
      const userId = userIdByMemberId.get(delivery.memberId);
      return userId
        ? captureSentNotification({ delivery, userId, channel: "expo_push" })
        : Effect.void;
    },
    { discard: true },
  );
});

export const facehashAvatarUrl = (actor: NotificationActor): string => {
  const initials = [actor.firstName, actor.lastName]
    .map((name) => name?.trim().charAt(0) ?? "")
    .join("")
    .toUpperCase();

  const search = initials.length > 0 ? `?initials=${encodeURIComponent(initials)}` : "";
  return `${backendUrl}/facehash/${encodeURIComponent(actor.id)}.png${search}`;
};

export const PUSH_BODY_MAX_LENGTH = 178;

export const toPushSnippet = (text: string, maxLength: number = PUSH_BODY_MAX_LENGTH): string => {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 1).trimEnd()}…`;
};

const PushThreadData = Schema.Struct({
  activitySubjectKey: Schema.String,
  activityFocus: Schema.optional(Schema.String),
});

const pushThreadData = (data: unknown) =>
  Option.match(Schema.decodeUnknownOption(PushThreadData)(data), {
    onNone: () => ({}),
    onSome: ({ activitySubjectKey, activityFocus }) => ({
      threadKey: activitySubjectKey,
      activitySubjectKey,
      ...(activityFocus === undefined ? {} : { activityFocus }),
    }),
  });

export const buildPushMessages = (
  notifications: readonly PushableNotification[],
  tokensByMemberId: ReadonlyMap<string, readonly string[]>,
  badgeByMemberId?: ReadonlyMap<string, number>,
): ExpoPushMessage[] =>
  notifications.flatMap((notification) => {
    const badge = badgeByMemberId?.get(notification.memberId);
    const image =
      notification.avatar ??
      (notification.actor ? facehashAvatarUrl(notification.actor) : undefined);

    const subject = notification.subject ?? null;

    return (tokensByMemberId.get(notification.memberId) ?? []).map(
      (to): ExpoPushMessage => ({
        body: toPushSnippet(notification.body),
        data: {
          notificationId: notification.id,
          organizationId: notification.organizationId,
          ...(notification.redirectUrl ? { redirectUrl: notification.redirectUrl } : {}),
          ...pushThreadData(notification.data),
        },
        sound: "default",
        title: subject === null ? undefined : toPushSnippet(subject),
        to,
        ...(badge === undefined ? {} : { badge }),
        ...(image ? { mutableContent: true, richContent: { image } } : {}),
      }),
    );
  });

export interface ExpoNotificationPushOptions {
  readonly badge?: PushBadgeDefinition | undefined;
  readonly suppressedMemberIds: ReadonlySet<string>;
}

export const prunePushTokens = Effect.fn("notifications.prunePushTokens")(function* (
  tokens: readonly string[],
) {
  if (tokens.length === 0) return;

  const db = yield* PrismaService;

  yield* db.userPushToken.deleteMany({
    where: { expoPushToken: { in: [...tokens] } },
  });

  yield* Effect.log("Pruned unregistered push tokens", { count: tokens.length });
});

export const STALE_PUSH_TOKEN_MAX_AGE_MS = Duration.toMillis(Duration.days(60));

const ActiveSessions = Schema.parseJson(
  Schema.Array(Schema.Struct({ token: Schema.String, expiresAt: Schema.Number })),
);

export const activeSessionHashes = (raw: string | null, now: number) =>
  Option.fromNullable(raw).pipe(
    Option.flatMap(Schema.decodeUnknownOption(ActiveSessions)),
    Option.map((sessions) =>
      sessions
        .filter(({ expiresAt }) => expiresAt > now)
        .map(({ token }) => ({ token, hash: createHash("sha256").update(token).digest("hex") })),
    ),
    Option.getOrElse(() => []),
  );

export const pruneStalePushTokens = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const { count } = yield* db.userPushToken.deleteMany({
    where: { lastRegisteredAt: { lt: new Date(now - STALE_PUSH_TOKEN_MAX_AGE_MS) } },
  });

  yield* Effect.annotateCurrentSpan({ staleTokenCount: count });
  if (count > 0) yield* Effect.log("Pruned stale push tokens", { count });
}).pipe(Effect.withSpan("notifications.pruneStalePushTokens"));

export const sendExpoNotificationPushes = Effect.fn("notifications.sendExpoNotificationPushes")(
  (notifications: readonly PushableNotification[], options: ExpoNotificationPushOptions) =>
    Effect.gen(function* () {
      if (process.env.VITEST || process.env.IN_PLAYWRIGHT) return;

      const deliverable = notifications.filter(
        ({ memberId }) => !options.suppressedMemberIds.has(memberId),
      );
      if (deliverable.length === 0) return;

      const db = yield* PrismaService;
      const expo = Option.getOrThrowWith(
        yield* Effect.serviceOption(Expo),
        () => new Error("Expo service missing"),
      );
      const redis = yield* RedisClientService;

      const memberIds = [...new Set(deliverable.map(({ memberId }) => memberId))];

      const members = yield* db.member.findMany({
        select: {
          id: true,
          userId: true,
          user: {
            select: { pushTokens: { select: { expoPushToken: true, sessionTokenHash: true } } },
          },
        },
        where: { id: { in: memberIds } },
      });

      const now = yield* Clock.currentTimeMillis;
      const activeHashesByUserId = new Map(
        yield* Effect.forEach([...new Set(members.map(({ userId }) => userId))], (userId) =>
          Effect.gen(function* () {
            const raw = yield* redis.get(`reintersect::bauth::active-sessions-${userId}`);
            const indexed = activeSessionHashes(raw, now);
            const active = yield* Effect.forEach(indexed, ({ token, hash }) =>
              redis
                .get(`reintersect::bauth::${token}`)
                .pipe(Effect.map((session) => (session ? Option.some(hash) : Option.none()))),
            );

            return [userId, new Set(active.flatMap((hash) => Option.toArray(hash)))] as const;
          }),
        ),
      );

      const tokensByMemberId = new Map(
        members.map((member) => [
          member.id,
          member.user.pushTokens
            .filter(({ sessionTokenHash }) =>
              activeHashesByUserId.get(member.userId)?.has(sessionTokenHash),
            )
            .map(({ expoPushToken }) => expoPushToken),
        ]),
      );

      const memberIdsWithTokens = [...tokensByMemberId]
        .filter(([, tokens]) => tokens.length > 0)
        .map(([memberId]) => memberId);
      if (memberIdsWithTokens.length === 0) {
        yield* Effect.logDebug("No live-session Expo push tokens for notification recipients", {
          memberCount: memberIds.length,
          membersWithTokens: members.filter(({ user }) => user.pushTokens.length > 0).length,
          membersWithLiveSessionTokens: memberIdsWithTokens.length,
        });
        return;
      }

      const badgeDefinition = options.badge ?? "unread-count";
      const badgeByMemberId =
        typeof badgeDefinition === "number"
          ? new Map(memberIdsWithTokens.map((memberId) => [memberId, badgeDefinition]))
          : yield* resolveBadgeCounts(memberIdsWithTokens);

      const messages = buildPushMessages(deliverable, tokensByMemberId, badgeByMemberId);
      if (messages.length === 0) return;

      const { tickets, pendingReceipts, unregisteredTokens } = yield* expo.sendPushNotifications(
        messages,
        {
          onDeviceNotRegistered: prunePushTokens,
        },
      );

      yield* captureAcceptedExpoNotifications({
        notifications: deliverable,
        messages,
        tickets,
        userIdByMemberId: new Map(members.map(({ id, userId }) => [id, userId])),
      });

      yield* Effect.annotateCurrentSpan({
        messageCount: messages.length,
        unregisteredCount: unregisteredTokens.length,
      });

      if (pendingReceipts.length === 0) return;

      const receiptsQueue = Option.getOrThrowWith(
        yield* Effect.serviceOption(PushReceiptsQueue),
        () => new Error("Push receipts queue missing"),
      );
      yield* receiptsQueue.schedule(pendingReceipts);
    }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Failed to send Expo notification pushes", {
          cause: redactExpoPushTokens(Cause.pretty(cause)),
          notificationCount: notifications.length,
        }),
      ),
    ),
);
