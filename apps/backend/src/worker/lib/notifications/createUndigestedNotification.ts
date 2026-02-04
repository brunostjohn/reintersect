import { Schema, Effect } from "effect";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { CreateUndigestedNotificationJobOptions } from "./types";
import { createNotifications } from "./util";
import { Channel, Sink, Stream } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";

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
      actorId: string | undefined,
    ) {
      const members = yield* membersToNotify(payload, actorId);
      const notification = yield* create(payload);
      yield* createNotifications(members, { ...notification, notificationType: id });
    }),
    isJob: (jobId: string) => jobId.startsWith(id),
    parsePayload: (payloadUnknown: unknown) =>
      Schema.decodeUnknown(payload)(payloadUnknown).pipe(
        Effect.withSpan(`notifications.${id}.parsePayload`),
      ),
  }) as const;
