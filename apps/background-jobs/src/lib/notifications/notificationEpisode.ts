import type { NotificationEpisodeReceipt } from "./notificationEpisodeReceipt";
import type { Notification } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe, Schedule, Schema } from "effect";
import { captureCreatedNotifications } from "./notificationAnalytics";
import { notificationContentFields } from "./notificationContent";
import { readNotificationEpisodeReceipts } from "./notificationEpisodeReceipt";

export const NotificationEpisodeDataSchema = Schema.Struct({
  firstActivityId: Schema.String,
  throughActivityId: Schema.String,
});

export interface NotificationEpisodeState
  extends Schema.Schema.Type<typeof NotificationEpisodeDataSchema> {
  body: string;
  data: unknown;
  memberId: string;
}

export interface OpenNotificationEpisode extends NotificationEpisodeState {
  id: string;
  updatedAt: Date;
}

export class NotificationEpisodeChangedError extends Schema.TaggedError<NotificationEpisodeChangedError>()(
  "NotificationEpisodeChangedError",
  { notificationId: Schema.String },
) {}

interface CreateOrLoadNotificationEpisodesOptions<
  NotificationError,
  NotificationRequirements,
  RevalidationError,
  RevalidationRequirements,
  Recorded,
  RecordError,
  RecordRequirements,
> {
  activityId: string;
  groupId: string;
  memberIds: string[];
  memberIdsToCreate: string[];
  notification: Effect.Effect<Notification, NotificationError, NotificationRequirements>;
  notificationType: string;
  recordActivity: Effect.Effect<Recorded, RecordError, RecordRequirements>;
  revalidateMemberIdsToCreate?: (
    memberIds: string[],
  ) => Effect.Effect<string[], RevalidationError, RevalidationRequirements>;
}

interface NotificationEpisodeAcceptsActivityOptions {
  activityId: string;
  episode: Pick<OpenNotificationEpisode, "id" | "memberId">;
  receipts: HashMap.HashMap<string, NotificationEpisodeReceipt>;
}

export interface StoredNotificationEpisode {
  body: string;
  data: unknown;
  id: string;
  memberId: string;
  updatedAt: Date;
}

export const RECONCILE_NOTIFICATION_EPISODE_SCHEDULE = Schedule.exponential(
  Duration.millis(5),
).pipe(Schedule.jittered, Schedule.intersect(Schedule.recurs(3)));

export const decodeNotificationEpisode = Effect.fn("notifications.decodeEpisode")(function* (
  row: StoredNotificationEpisode,
) {
  const boundaries = yield* Schema.decodeUnknown(NotificationEpisodeDataSchema)(row.data);

  return { ...row, ...boundaries };
});

const notificationEpisodeAcceptsActivity = ({
  activityId,
  episode,
  receipts,
}: NotificationEpisodeAcceptsActivityOptions) =>
  pipe(
    HashMap.get(receipts, episode.memberId),
    Option.match({
      onNone: () => true,
      onSome: (receipt) => {
        if (receipt.notificationId !== episode.id) {
          return receipt.throughActivityId < activityId;
        }

        return (
          receipt.previousThroughActivityId === undefined ||
          receipt.previousThroughActivityId < activityId
        );
      },
    }),
  );

export const createOrLoadNotificationEpisodes = Effect.fn("notifications.createOrLoadEpisodes")(
  function* <
    NotificationError,
    NotificationRequirements,
    RevalidationError,
    RevalidationRequirements,
    Recorded,
    RecordError,
    RecordRequirements,
  >({
    activityId,
    groupId,
    memberIds,
    memberIdsToCreate,
    notification,
    notificationType,
    recordActivity,
    revalidateMemberIdsToCreate,
  }: CreateOrLoadNotificationEpisodesOptions<
    NotificationError,
    NotificationRequirements,
    RevalidationError,
    RevalidationRequirements,
    Recorded,
    RecordError,
    RecordRequirements
  >) {
    const db = yield* PrismaService;

    const loadRows = db.notification.findMany({
      where: {
        activeEpisodeGroupId: groupId,
        isArchived: false,
        isRead: false,
        memberId: { in: memberIds },
        notificationType,
      },
      select: {
        body: true,
        data: true,
        id: true,
        memberId: true,
        updatedAt: true,
      },
    });
    const creationMemberIds = HashSet.fromIterable(memberIdsToCreate);
    const initialEpisodes = yield* pipe(
      yield* loadRows,
      Array.map(decodeNotificationEpisode),
      Effect.all,
    );
    const initialReceipts = yield* readNotificationEpisodeReceipts({
      groupId,
      memberIds,
      notificationType,
    });
    const initialEpisodeMemberIds = pipe(
      initialEpisodes,
      Array.map(({ memberId }) => memberId),
      HashSet.fromIterable,
    );
    const membersMissingEpisodes = pipe(
      memberIdsToCreate,
      Array.filter((memberId) => !HashSet.has(initialEpisodeMemberIds, memberId)),
    );
    const membersAllowedByReceipt = pipe(
      membersMissingEpisodes,
      Array.filter((memberId) =>
        pipe(
          HashMap.get(initialReceipts, memberId),
          Option.match({
            onNone: () => true,
            onSome: ({ throughActivityId }) => throughActivityId < activityId,
          }),
        ),
      ),
    );
    const membersAllowedByReceiptSet = HashSet.fromIterable(membersAllowedByReceipt);
    const membersBlockedByReceipt = pipe(
      membersMissingEpisodes,
      Array.filter((memberId) => !HashSet.has(membersAllowedByReceiptSet, memberId)),
    );
    const episodesBeforeCreate =
      membersBlockedByReceipt.length === 0
        ? initialEpisodes
        : yield* pipe(yield* loadRows, Array.map(decodeNotificationEpisode), Effect.all);
    const acceptedEpisodesBeforeCreate = pipe(
      episodesBeforeCreate,
      Array.filter((episode) =>
        notificationEpisodeAcceptsActivity({ activityId, episode, receipts: initialReceipts }),
      ),
    );
    const episodeMemberIdsBeforeCreate = pipe(
      episodesBeforeCreate,
      Array.map(({ memberId }) => memberId),
      HashSet.fromIterable,
    );
    const membersAllowedToOpen = pipe(
      membersAllowedByReceipt,
      Array.filter((memberId) => !HashSet.has(episodeMemberIdsBeforeCreate, memberId)),
    );
    const earlierEpisodesBeforeCreate = pipe(
      acceptedEpisodesBeforeCreate,
      Array.filter(
        (episode) =>
          HashSet.has(creationMemberIds, episode.memberId) && activityId < episode.firstActivityId,
      ),
    );

    if (membersAllowedToOpen.length === 0 && earlierEpisodesBeforeCreate.length === 0) {
      const episodesByMemberId = pipe(
        acceptedEpisodesBeforeCreate,
        Array.map((episode) => [episode.memberId, episode] as const),
        HashMap.fromIterable,
      );

      return {
        acceptedEpisodes: pipe(
          acceptedEpisodesBeforeCreate,
          Array.map(({ id: notificationId, memberId }) => ({ memberId, notificationId })),
        ),
        created: [],
        recorded: yield* recordActivity,
        episodes: pipe(
          memberIds,
          Array.filterMap((memberId) => HashMap.get(episodesByMemberId, memberId)),
        ),
      };
    }

    const resolvedNotification = yield* notification;
    const { created, recorded } = yield* membersAllowedToOpen.length === 0
      ? Effect.map(recordActivity, (result) => ({ created: [], recorded: result }))
      : db.$transaction(
          Effect.gen(function* () {
            const revalidatedMemberIds = revalidateMemberIdsToCreate
              ? yield* revalidateMemberIdsToCreate(membersAllowedToOpen)
              : membersAllowedToOpen;
            if (revalidatedMemberIds.length === 0) {
              return { created: [], recorded: yield* recordActivity };
            }

            const rows = yield* db.notification.createManyAndReturn({
              data: pipe(
                revalidatedMemberIds,
                Array.map((memberId) => ({
                  ...notificationContentFields(resolvedNotification),
                  activeEpisodeGroupId: groupId,
                  memberId,
                  notificationType,
                })),
              ),
              skipDuplicates: true,
            });

            return { created: rows, recorded: yield* recordActivity };
          }),
        );
    yield* captureCreatedNotifications(created);

    const episodes = yield* Effect.gen(function* () {
      const receipts = yield* readNotificationEpisodeReceipts({
        groupId,
        memberIds,
        notificationType,
      });
      const loadedEpisodes = yield* pipe(
        yield* loadRows,
        Array.map(decodeNotificationEpisode),
        Effect.all,
        Effect.map(
          Array.filter((episode) =>
            notificationEpisodeAcceptsActivity({ activityId, episode, receipts }),
          ),
        ),
      );
      const earlierEpisodes = pipe(
        loadedEpisodes,
        Array.filter(
          (episode) =>
            HashSet.has(creationMemberIds, episode.memberId) &&
            activityId < episode.firstActivityId,
        ),
      );
      if (earlierEpisodes.length === 0) return loadedEpisodes;

      yield* Effect.forEach(
        earlierEpisodes,
        (episode) =>
          db.notification.updateMany({
            where: {
              activeEpisodeGroupId: groupId,
              id: episode.id,
              isArchived: false,
              isRead: false,
              memberId: episode.memberId,
              updatedAt: episode.updatedAt,
            },
            data: notificationContentFields(resolvedNotification),
          }),
        { discard: true },
      );

      const reconciledReceipts = yield* readNotificationEpisodeReceipts({
        groupId,
        memberIds,
        notificationType,
      });
      const reconciledEpisodes = yield* pipe(
        yield* loadRows,
        Array.map(decodeNotificationEpisode),
        Effect.all,
        Effect.map(
          Array.filter((episode) =>
            notificationEpisodeAcceptsActivity({
              activityId,
              episode,
              receipts: reconciledReceipts,
            }),
          ),
        ),
      );
      const missedEpisode = pipe(
        reconciledEpisodes,
        Array.findFirst(
          (episode) =>
            HashSet.has(creationMemberIds, episode.memberId) &&
            activityId < episode.firstActivityId,
        ),
      );
      if (Option.isSome(missedEpisode)) {
        return yield* new NotificationEpisodeChangedError({
          notificationId: missedEpisode.value.id,
        });
      }

      return reconciledEpisodes;
    }).pipe(
      Effect.retry({
        schedule: RECONCILE_NOTIFICATION_EPISODE_SCHEDULE,
        while: (error) => error instanceof NotificationEpisodeChangedError,
      }),
    );
    const episodesByMemberId = pipe(
      episodes,
      Array.map((episode) => [episode.memberId, episode] as const),
      HashMap.fromIterable,
    );
    const orderedEpisodes = pipe(
      memberIds,
      Array.filterMap((memberId) => HashMap.get(episodesByMemberId, memberId)),
    );

    return {
      acceptedEpisodes: pipe(
        [...acceptedEpisodesBeforeCreate, ...created, ...episodes],
        Array.map(
          ({ id: notificationId, memberId }) => [memberId, { memberId, notificationId }] as const,
        ),
        HashMap.fromIterable,
        (acceptedEpisodesByMemberId) =>
          pipe(
            memberIds,
            Array.filterMap((memberId) => HashMap.get(acceptedEpisodesByMemberId, memberId)),
          ),
      ),
      created,
      episodes: orderedEpisodes,
      recorded,
    };
  },
);
