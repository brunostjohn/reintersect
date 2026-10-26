import type { ActivitySignalBuilder } from "#activity/notificationSignals";
import type { LayersProvidedByMainLive } from "#layers";
import type { NotificationEpisodeSchedule } from "./notificationEpisodeDelivery";
import type { NotificationEpisodeActivity } from "./notificationEpisodeWindow";
import type { CreateEpisodeDigestContentOptions } from "./runNotificationEpisodeDigest";
import type { CreateNotificationContext, Notification, NotificationEpisodeFollowUp } from "./types";
import { captureException } from "@sentry/bun";
import { Array, Cause, Effect, Option, pipe, Schema } from "effect";
import { buildNotificationSignals, recordNotificationSignals } from "#activity/notificationSignals";
import { joinedEpisodeRows, recordEpisodeActivity } from "./activityEpisode";
import { createOrLoadNotificationEpisodes } from "./notificationEpisode";
import {
  deliverNotificationEpisodes,
  scheduleNotificationEpisodeDigests,
  timingForNotificationEpisode,
} from "./notificationEpisodeDelivery";
import { recordNotificationEpisodeActivity } from "./notificationEpisodeReceipt";
import { advanceNotificationEpisodeWindows } from "./notificationEpisodeWindow";
import { runNotificationEpisodeDigest } from "./runNotificationEpisodeDigest";
import { runNotificationFollowUp } from "./util";

type NotificationEpisodeEffect<A> = Effect.Effect<A, unknown, LayersProvidedByMainLive>;

interface ReportInitialEpisodeAlertErrorOptions {
  cause: Cause.Cause<unknown>;
  notificationIds: string[];
  notificationType: string;
}

const reportInitialEpisodeAlertError = ({
  cause,
  notificationIds,
  notificationType,
}: ReportInitialEpisodeAlertErrorOptions) =>
  Effect.sync(() =>
    captureException(Cause.squash(cause), {
      extra: { notificationIds, notificationType },
    }),
  ).pipe(
    Effect.catchAllCause(() => Effect.void),
    Effect.zipRight(
      Effect.logError("Failed to deliver initial notification episode alert", {
        cause,
        notificationIds,
        notificationType,
      }),
    ),
  );

interface CreateNotificationEpisodeOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  AfterCreateDependencies,
> {
  activity?: ActivitySignalBuilder<
    Schema.Schema.Type<Schema.Struct<Fields>>,
    LayersProvidedByMainLive
  >;
  afterCreate?: NotificationEpisodeFollowUp<
    Schema.Schema.Type<Schema.Struct<Fields>>,
    AfterCreateDependencies
  >;
  createDigested: (
    options: CreateEpisodeDigestContentOptions<Schema.Schema.Type<Schema.Struct<Fields>>>,
  ) => NotificationEpisodeEffect<Notification | undefined>;
  createFirst: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<Notification>;
  digest: (payload: Schema.Schema.Type<Schema.Struct<Fields>>) => NotificationEpisodeSchedule;
  extractActivity: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<NotificationEpisodeActivity>;
  extractGroupId: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<string>;
  filterAlertRecipients?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<string[]>;
  id: Id;
  membersToNotify: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => NotificationEpisodeEffect<string[]>;
  membersToCreate?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<string[]>;
  membersToCreateAtInsert?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => NotificationEpisodeEffect<string[]>;
  payload: Schema.Struct<Fields>;
}

export const createNotificationEpisode = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  AfterCreateDependencies = never,
>({
  afterCreate,
  createDigested,
  createFirst,
  digest,
  activity: buildSignals,
  extractActivity,
  extractGroupId,
  filterAlertRecipients,
  id,
  membersToCreate,
  membersToCreateAtInsert,
  membersToNotify,
  payload: payloadSchema,
}: CreateNotificationEpisodeOptions<Id, Fields, AfterCreateDependencies>) => {
  const revalidateMembersToCreate = membersToCreateAtInsert ?? membersToCreate;
  const digestPayloadSchema = Schema.Struct({
    deadlineAt: Schema.Number,
    groupId: Schema.String,
    memberId: Schema.String,
    notificationId: Schema.String,
    payload: payloadSchema,
  });

  return {
    id,
    payload: payloadSchema,
    isDigested: true,
    first: {
      isJob: (jobId: string) => jobId.startsWith(id) && !jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(payloadSchema)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.first.run`)(function* (
        payload: Schema.Schema.Type<Schema.Struct<Fields>>,
        context: CreateNotificationContext,
      ) {
        const members = yield* membersToNotify(payload, context);
        if (members.length === 0) return;
        const creationMembers = membersToCreate
          ? yield* membersToCreate(members, payload)
          : members;

        const activity = yield* extractActivity(payload);
        const groupId = yield* extractGroupId(payload);
        const schedule = digest(payload);
        const activitySignals = yield* buildNotificationSignals({
          build: buildSignals,
          payload,
          context,
          memberIds: members,
        });
        const { acceptedEpisodes, created, episodes } = yield* createOrLoadNotificationEpisodes({
          activityId: activity.id,
          groupId,
          memberIds: members,
          memberIdsToCreate: creationMembers,
          notification: createFirst(payload),
          notificationType: id,
          recordsActivity: Option.isNone(activitySignals),
          revalidateMemberIdsToCreate: revalidateMembersToCreate
            ? (memberIds) => revalidateMembersToCreate(memberIds, payload)
            : undefined,
        });
        yield* recordNotificationEpisodeActivity({
          activityId: activity.id,
          episodes: acceptedEpisodes,
          groupId,
          notificationType: id,
        });
        yield* Option.match(activitySignals, {
          onNone: () =>
            recordEpisodeActivity(
              joinedEpisodeRows({ acceptedEpisodes, created, episodes, notificationType: id }),
            ),
          onSome: (signals) => recordNotificationSignals(signals),
        });

        yield* Effect.gen(function* () {
          const createdMemberIds = pipe(
            created,
            Array.map(({ memberId }) => memberId),
          );
          const alertMemberIds = filterAlertRecipients
            ? yield* filterAlertRecipients(createdMemberIds, payload)
            : createdMemberIds;

          yield* deliverNotificationEpisodes(created, alertMemberIds);
        }).pipe(
          Effect.catchAllCause((cause) =>
            reportInitialEpisodeAlertError({
              cause,
              notificationIds: pipe(
                created,
                Array.map(({ id: notificationId }) => notificationId),
              ),
              notificationType: id,
            }),
          ),
          Effect.when(() => Array.isNonEmptyReadonlyArray(created)),
        );
        yield* runNotificationFollowUp({
          afterCreate,
          context: {
            firstActivityId: activity.id,
            groupId,
            throughActivityId: activity.id,
          },
          notificationType: id,
          payload,
          rows: created,
        }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(created)));

        const windows = yield* advanceNotificationEpisodeWindows({
          activity,
          episodes: pipe(
            episodes,
            Array.map((episode) => ({
              memberId: episode.memberId,
              notificationId: episode.id,
              ...timingForNotificationEpisode(schedule, episode),
            })),
          ),
        });
        yield* scheduleNotificationEpisodeDigests({
          groupId,
          notificationType: id,
          payload,
          windows,
        });

        yield* Effect.log(
          {
            activityId: activity.id,
            groupId,
            members,
            notificationIds: pipe(
              episodes,
              Array.map(({ id: notificationId }) => notificationId),
            ),
          },
          "Notification episode event",
        );
      }),
    },
    digested: {
      id: `${id}-digested`,
      payload: digestPayloadSchema,
      isDigested: true,
      isJob: (jobId: string) => jobId.startsWith(`${id}-digested`),
      parsePayload: (payloadUnknown: unknown) =>
        Schema.decodeUnknown(digestPayloadSchema)(payloadUnknown).pipe(
          Effect.withSpan(`notifications.${id}.parsePayload`),
        ),
      run: Effect.fn(`notifications.${id}.digested.run`)(
        (digestPayload: Schema.Schema.Type<typeof digestPayloadSchema>) =>
          runNotificationEpisodeDigest({
            ...digestPayload,
            afterCreate,
            createDigested,
            filterAlertRecipients,
            notificationType: id,
            schedule: digest(digestPayload.payload),
          }),
      ),
    },
  } as const;
};
