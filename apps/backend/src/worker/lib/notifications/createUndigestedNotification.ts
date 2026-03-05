import type { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import type { CreateNotificationContext, CreateUndigestedNotificationJobOptions } from "./types";
import { Effect, Schema } from "effect";
import { createNotifications } from "./util";

export const createUndigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized,
>({
  id,
  payload,
  membersToNotify,
  create,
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
    payload,
    isDigested: false,
    run: Effect.fn(`notifications.${id}.run`)(function* (
      payload: Schema.Schema.Type<Schema.Struct<Fields>>,
      context: CreateNotificationContext,
    ) {
      const members = yield* membersToNotify(payload, context);
      const notification = yield* create(payload, context);
      yield* createNotifications(members, { ...notification, notificationType: id });
    }),
    isJob: (jobId: string) => jobId.startsWith(id),
    parsePayload: (payloadUnknown: unknown) =>
      Schema.decodeUnknown(payload)(payloadUnknown).pipe(
        Effect.withSpan(`notifications.${id}.parsePayload`),
      ),
  }) as const;
