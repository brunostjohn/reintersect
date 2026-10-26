import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivityPushPolicy } from "./activityPush";
import type { PushBadgeDefinition } from "./badge";
import type {
  CreatedNotificationRow,
  NotificationActor,
  Notification as NotificationContent,
} from "./types";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import {
  type NotificationDeliveryEncoded,
  type NotificationEncoded,
  NotificationSchema,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { currentTraceContext } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { stringify } from "superjson";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { pushPolicyForRows } from "./activityEpisode";
import { activityMemberIds } from "./activityGate";
import { activityPushPolicy, pushDeliveries } from "./activityPush";
import { planActivity, recordActivity } from "./activityWriter";
import { withoutDndSilencedPushes } from "./dndMembers";
import { sendExpoNotificationPushes } from "./expoPush";
import { resolveFocusedMembers } from "./focusedMembers";
import { captureCreatedNotifications } from "./notificationAnalytics";
import { notificationContentFields } from "./notificationContent";
import { tryPipeline } from "./redis";
import { sendNewNotificationPushes } from "./webPush";

export const notificationKey = (memberId: string) => `reintersect::notifications::{${memberId}}`;

interface NotificationFollowUpOptions<Payload, Context, Dependencies> {
  readonly afterCreate:
    | ((
        rows: ReadonlyArray<CreatedNotificationRow>,
        payload: Payload,
        context: Context,
      ) => Effect.Effect<void, unknown, Dependencies>)
    | undefined;
  readonly context: Context;
  readonly notificationType: string;
  readonly payload: Payload;
  readonly rows: ReadonlyArray<CreatedNotificationRow>;
}

export const runNotificationFollowUp = <Payload, Context, Dependencies>({
  afterCreate,
  context,
  notificationType,
  payload,
  rows,
}: NotificationFollowUpOptions<Payload, Context, Dependencies>) =>
  afterCreate === undefined
    ? Effect.void
    : afterCreate(rows, payload, context).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Notification follow-up failed after the rows committed", {
            cause,
            notificationType,
          }),
        ),
      );

export const createNotificationDeliveries = Effect.fn("notifications.createNotificationDeliveries")(
  function* (notifications: ReadonlyArray<NotificationEncoded>) {
    const db = yield* PrismaService;

    const members = yield* db.member.findMany({
      where: {
        id: {
          in: pipe(
            notifications,
            Array.map(({ memberId }) => memberId),
          ),
        },
      },
      select: { id: true, organizationId: true },
    });
    const organizationsByMemberId = HashMap.fromIterable(
      pipe(
        members,
        Array.map(({ id, organizationId }) => [id, organizationId] as const),
      ),
    );

    return yield* Effect.forEach(notifications, (notification) =>
      Effect.gen(function* () {
        const publicNotification = yield* Schema.decodeUnknown(NotificationSchema)(notification);
        const organizationId = yield* pipe(
          organizationsByMemberId,
          HashMap.get(notification.memberId),
          Option.match({
            onNone: () =>
              Effect.dieMessage(
                `Notification recipient member ${notification.memberId} does not exist`,
              ),
            onSome: Effect.succeed,
          }),
        );

        return { ...publicNotification, organizationId };
      }),
    );
  },
);

interface ReportRealtimePublishErrorOptions {
  readonly cause: unknown;
  readonly context: Readonly<Record<string, number | string>>;
  readonly message: string;
}

const reportRealtimePublishError = ({
  cause,
  context,
  message,
}: ReportRealtimePublishErrorOptions) =>
  Effect.sync(() => captureException(cause, { extra: context })).pipe(
    Effect.catchAllCause(() => Effect.void),
    Effect.zipRight(Effect.logError(message, { cause, ...context })),
  );

export const publishNotifications = Effect.fn("notifications.publishNotifications")(function* (
  deliveries: ReadonlyArray<NotificationDeliveryEncoded>,
) {
  const redis = yield* RedisClientService;
  const traceContext = yield* currentTraceContext;

  const pipeline = redis.getConnection.pipeline();

  yield* Effect.annotateCurrentSpan({
    "messaging.batch.message_count": deliveries.length,
    "messaging.operation.name": "send",
    "messaging.system": "redis",
  });

  yield* Effect.forEach(deliveries, (delivery) =>
    Effect.try(() =>
      pipeline.publish(
        notificationKey(delivery.memberId),
        stringify(
          Option.match(traceContext, {
            onNone: () => delivery,
            onSome: (context) => ({ ...delivery, traceContext: context }),
          }),
        ),
      ),
    ).pipe(
      Effect.catchAll((cause) =>
        reportRealtimePublishError({
          cause,
          message: "Failed to serialize notification for publish",
          context: { notificationId: delivery.id },
        }),
      ),
    ),
  );

  yield* tryPipeline(async () => await pipeline.exec(), pipeline).pipe(
    Effect.catchAll((cause) =>
      reportRealtimePublishError({
        cause,
        message: "Failed to publish realtime notifications",
        context: { notificationCount: deliveries.length },
      }),
    ),
  );
});

interface CreateNotificationsOptions {
  alertMemberIds?: ReadonlyArray<string>;
  deferDelivery?: boolean;
  activitySignals?: ReadonlyArray<ActivitySignal> | undefined;
}

export const createNotifications = Effect.fn("notifications.createNotifications")(function* (
  memberIds: string[],
  {
    notificationType,
    badge,
    ...content
  }: NotificationContent & { notificationType: string; badge?: PushBadgeDefinition },
  {
    alertMemberIds = memberIds,
    deferDelivery = false,
    activitySignals,
  }: CreateNotificationsOptions = {},
) {
  const db = yield* PrismaService;

  if (activitySignals !== undefined) {
    return yield* createSignalledNotifications({
      memberIds,
      content: { ...content, notificationType },
      badge,
      alertMemberIds,
      deferDelivery,
      activitySignals,
    });
  }

  const activityMembers = yield* activityMemberIds(memberIds);
  const plan = yield* Effect.transposeMapOption(
    Option.liftPredicate(
      Array.filter(memberIds, (memberId) => HashSet.has(activityMembers, memberId)),
      Array.isNonEmptyReadonlyArray,
    ),
    (planned) =>
      planActivity({
        notificationType,
        data: content.data,
        deleteKeys: content.deleteKeys,
        memberIds: planned,
      }),
  );
  const insert = insertNotifications(memberIds, { ...content, notificationType });
  const notifications = yield* Option.match(plan, {
    onNone: () => insert,
    onSome: (activityPlan) =>
      db.$transaction(
        Effect.gen(function* () {
          const rows = yield* insert;

          yield* recordActivity({
            plan: activityPlan,
            sourceKeyByMemberId: HashMap.fromIterable(
              Array.map(rows, ({ id, memberId }) => [memberId, id] as const),
            ),
          });

          return rows;
        }),
      ),
  });

  yield* deliverCreatedNotifications({
    notifications,
    alertMemberIds,
    badge,
    actor: content.data.actor,
    pushPolicy: activityPushPolicy({ activityMemberIds: activityMembers, plan }),
  }).pipe(Effect.unless(() => deferDelivery));

  return notifications;
});

const insertNotifications = (
  memberIds: ReadonlyArray<string>,
  { notificationType, ...content }: NotificationContent & { notificationType: string },
) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.createManyAndReturn({
      data: pipe(
        memberIds,
        Array.map((memberId) => ({
          ...(content.deduplicationKey === undefined
            ? {}
            : {
                id: createHash("sha256")
                  .update(JSON.stringify([content.deduplicationKey, memberId]))
                  .digest("hex"),
              }),
          ...notificationContentFields(content),
          memberId,
          notificationType,
        })),
      ),
      ...(content.deduplicationKey === undefined ? {} : { skipDuplicates: true }),
    }),
  );

interface CreateSignalledNotificationsOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly content: NotificationContent & { notificationType: string };
  readonly badge: PushBadgeDefinition | undefined;
  readonly alertMemberIds: ReadonlyArray<string>;
  readonly deferDelivery: boolean;
  readonly activitySignals: ReadonlyArray<ActivitySignal>;
}

const createSignalledNotifications = Effect.fn("notifications.createSignalledNotifications")(
  function* ({
    memberIds,
    content,
    badge,
    alertMemberIds,
    deferDelivery,
    activitySignals,
  }: CreateSignalledNotificationsOptions) {
    const db = yield* PrismaService;

    const record = Effect.gen(function* () {
      const rows = yield* insertNotifications(memberIds, content);
      const policy = yield* recordNotificationSignals(activitySignals, content.deleteKeys);

      return { notifications: rows, pushPolicy: policy };
    });
    const { notifications, pushPolicy } = yield* Array.isEmptyReadonlyArray(activitySignals)
      ? record
      : db.$transaction(record);

    yield* deliverCreatedNotifications({
      notifications,
      alertMemberIds,
      badge,
      actor: content.data.actor,
      pushPolicy,
    }).pipe(Effect.unless(() => deferDelivery));

    return notifications;
  },
);

interface SendNotificationAlertsOptions {
  readonly deliveries: ReadonlyArray<NotificationDeliveryEncoded>;
  readonly pushPolicy: ActivityPushPolicy;
  readonly badge?: PushBadgeDefinition | undefined;
  readonly actor?: NotificationActor | undefined;
}

export const sendNotificationAlerts = Effect.fn("notifications.sendAlerts")(function* ({
  deliveries,
  pushPolicy,
  badge,
  actor,
}: SendNotificationAlertsOptions) {
  yield* publishNotifications(deliveries);

  const pushes = yield* withoutDndSilencedPushes(pushDeliveries(deliveries, pushPolicy));
  if (pushes.length === 0) return;

  yield* sendNewNotificationPushes(pushes);
  const suppressedMemberIds = yield* resolveFocusedMembers(pushes);
  yield* sendExpoNotificationPushes(
    pushes.map((delivery) => ({ ...delivery, actor })),
    { badge, suppressedMemberIds },
  );
});

interface DeliverCreatedNotificationsOptions {
  readonly notifications: ReadonlyArray<NotificationEncoded>;
  readonly alertMemberIds: ReadonlyArray<string>;
  readonly badge?: PushBadgeDefinition | undefined;
  readonly actor?: NotificationActor | undefined;
  readonly pushPolicy?: ActivityPushPolicy | undefined;
}

export const deliverCreatedNotifications = Effect.fn("notifications.deliverCreatedNotifications")(
  function* ({
    notifications,
    alertMemberIds,
    badge,
    actor,
    pushPolicy,
  }: DeliverCreatedNotificationsOptions) {
    yield* captureCreatedNotifications(notifications);

    const alertMemberIdSet = HashSet.fromIterable(alertMemberIds);
    const alertNotifications = pipe(
      notifications,
      Array.filter(({ memberId }) => HashSet.has(alertMemberIdSet, memberId)),
    );

    if (alertNotifications.length === 0) return;

    const policy = yield* Option.match(Option.fromNullable(pushPolicy), {
      onNone: () => pushPolicyForRows(alertNotifications),
      onSome: Effect.succeed,
    });
    const alertDeliveries = yield* createNotificationDeliveries(alertNotifications);

    yield* sendNotificationAlerts({
      deliveries: alertDeliveries,
      pushPolicy: policy,
      badge,
      actor,
    });
  },
);
