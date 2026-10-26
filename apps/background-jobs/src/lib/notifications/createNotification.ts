import type { LayersProvidedByMainLive } from "#layers";
import type { CreateNotificationContext, CreateNotificationJobOptions } from "./types";
import { Effect, Option, Schema } from "effect";
import { buildNotificationSignals, recordNotificationSignals } from "#activity/notificationSignals";
import { createNotifications, runNotificationFollowUp } from "#lib/notifications/util";
import { NO_ACTIVITY_PUSHES } from "./activityPush";
import { createEphemeralNotifications } from "./createEphemeralNotifications";

export const createNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
  AfterCreateDependencies = never,
  AlertDependencies extends LayersProvidedByMainLive = never,
  ActivityDependencies extends LayersProvidedByMainLive = never,
  CreateDependencies extends LayersProvidedByMainLive = never,
>({
  id,
  payload: payloadSchema,
  membersToNotify,
  create,
  afterCreate,
  ephemeral = false,
  badge,
  filterAlertRecipients,
  membersToCreate = (memberIds) => Effect.succeed(memberIds),
  activity,
}: CreateNotificationJobOptions<
  Id,
  Fields,
  MembersErrors,
  MembersDependencies,
  Errors,
  Dependencies,
  AfterCreateDependencies,
  AlertDependencies,
  ActivityDependencies,
  CreateDependencies
>) =>
  ({
    id,
    payload: payloadSchema,
    isDigested: false,
    membersToNotify,
    run: Effect.fn(`notifications.${id}.run`)(function* (
      payload: Schema.Schema.Type<Schema.Struct<Fields>>,
      context: CreateNotificationContext,
    ) {
      const members = yield* membersToNotify(payload, context);
      if (members.length === 0) return;
      const notification = yield* create(payload, context);
      if (!notification) {
        yield* Effect.annotateCurrentSpan({
          skipped: true,
          skippedReason: "Notification no longer applies",
        });
        return;
      }
      const notificationWithType = { ...notification, notificationType: id };
      const activitySignals = yield* buildNotificationSignals({
        build: activity,
        payload,
        context,
        memberIds: members,
      });
      const creationMembers = yield* membersToCreate(members, payload);
      const alertMemberIds = filterAlertRecipients
        ? yield* filterAlertRecipients(creationMembers, payload, context)
        : creationMembers;
      if (ephemeral) {
        const pushPolicy = yield* Option.match(activitySignals, {
          onNone: () => Effect.succeed(NO_ACTIVITY_PUSHES),
          onSome: (signals) => recordNotificationSignals(signals, notification.deleteKeys),
        });

        if (alertMemberIds.length === 0) return;
        if (!notificationWithType.ephemeralId) {
          return yield* Effect.dieMessage(
            `Ephemeral notification "${id}" must return a stable ephemeralId`,
          );
        }
        yield* createEphemeralNotifications(alertMemberIds, {
          ...notificationWithType,
          ephemeralId: notificationWithType.ephemeralId,
          badge,
          pushPolicy,
        });
        return;
      }
      const created = yield* createNotifications(
        creationMembers,
        { ...notificationWithType, badge },
        {
          alertMemberIds,
          deferDelivery: context.deferDelivery,
          activitySignals: Option.getOrUndefined(activitySignals),
        },
      );

      yield* runNotificationFollowUp({
        afterCreate,
        context,
        notificationType: id,
        payload,
        rows: created,
      });

      return created;
    }),
    isJob: (jobId: string) => jobId.startsWith(id),
    parsePayload: (payloadUnknown: unknown) =>
      Schema.decodeUnknown(payloadSchema)(payloadUnknown).pipe(
        Effect.withSpan(`notifications.${id}.parsePayload`),
      ),
  }) as const;
