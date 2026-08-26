import type { LayersProvidedByMainLive } from "#layers";
import type { CreateNotificationContext, CreateUndigestedNotificationJobOptions } from "./types";
import { Effect, Schema } from "effect";
import { createNotifications } from "#lib/notifications/util";
import { createEphemeralNotifications } from "./createEphemeralNotifications";

export const createUndigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
>({
  id,
  payload: payloadSchema,
  membersToNotify,
  create,
  ephemeral = false,
  filterAlertRecipients,
}: CreateUndigestedNotificationJobOptions<
  Id,
  Fields,
  MembersErrors,
  MembersDependencies,
  Errors,
  Dependencies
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
      const alertMemberIds = filterAlertRecipients
        ? yield* filterAlertRecipients(members, payload, context)
        : members;
      if (ephemeral) {
        if (alertMemberIds.length === 0) return;
        if (!notificationWithType.ephemeralId) {
          return yield* Effect.dieMessage(
            `Ephemeral notification "${id}" must return a stable ephemeralId`,
          );
        }
        yield* createEphemeralNotifications(alertMemberIds, {
          ...notificationWithType,
          ephemeralId: notificationWithType.ephemeralId,
        });
        return;
      }
      yield* createNotifications(members, notificationWithType, { alertMemberIds });
    }),
    isJob: (jobId: string) => jobId.startsWith(id),
    parsePayload: (payloadUnknown: unknown) =>
      Schema.decodeUnknown(payloadSchema)(payloadUnknown).pipe(
        Effect.withSpan(`notifications.${id}.parsePayload`),
      ),
  }) as const;
