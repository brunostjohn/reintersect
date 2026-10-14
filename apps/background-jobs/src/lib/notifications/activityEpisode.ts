import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { activityMemberIds } from "./activityGate";
import { activityPushPolicy, LEGACY_PUSH_POLICY } from "./activityPush";
import { planActivity, recordActivity } from "./activityWriter";

export interface ActivityEpisodeRow {
  readonly id: string;
  readonly memberId: string;
  readonly notificationType: string;
  readonly data: unknown;
  readonly deleteKeys?: ReadonlyArray<string> | undefined;
}

const planEpisodeRows = Effect.fn("activity.episode.plan")(function* (
  rows: ReadonlyArray<ActivityEpisodeRow>,
) {
  const activityMembers = yield* activityMemberIds(Array.map(rows, ({ memberId }) => memberId));
  const planned = Array.filter(rows, ({ memberId }) => HashSet.has(activityMembers, memberId));

  return yield* Option.match(Array.head(planned), {
    onNone: () => Effect.succeed({ activityMembers, plan: Option.none(), planned }),
    onSome: (first) =>
      planActivity({
        notificationType: first.notificationType,
        data: first.data,
        deleteKeys: first.deleteKeys ?? [],
        memberIds: Array.map(planned, ({ memberId }) => memberId),
      }).pipe(Effect.map((plan) => ({ activityMembers, plan: Option.some(plan), planned }))),
  });
});

export const recordEpisodeActivity = Effect.fn("activity.episode.record")(function* (
  rows: ReadonlyArray<ActivityEpisodeRow>,
) {
  if (Array.isEmptyReadonlyArray(rows)) return LEGACY_PUSH_POLICY;

  const { activityMembers, plan, planned } = yield* planEpisodeRows(rows);

  yield* Effect.transposeMapOption(plan, (activityPlan) =>
    recordActivity({
      plan: activityPlan,
      sourceKeyByMemberId: HashMap.fromIterable(
        Array.map(planned, ({ id, memberId }) => [memberId, id] as const),
      ),
    }),
  );

  return activityPushPolicy({ activityMemberIds: activityMembers, plan });
});

export const pushPolicyForRows = Effect.fn("activity.pushPolicyForRows")(function* (
  rows: ReadonlyArray<ActivityEpisodeRow>,
) {
  if (Array.isEmptyReadonlyArray(rows)) return LEGACY_PUSH_POLICY;

  const { activityMembers, plan } = yield* planEpisodeRows(rows);

  return activityPushPolicy({ activityMemberIds: activityMembers, plan });
});

interface JoinedEpisodeRowsOptions {
  readonly acceptedEpisodes: ReadonlyArray<{ readonly notificationId: string }>;
  readonly created: ReadonlyArray<{ readonly id: string }>;
  readonly episodes: ReadonlyArray<{
    readonly id: string;
    readonly memberId: string;
    readonly data: unknown;
  }>;
  readonly notificationType: string;
}

export const joinedEpisodeRows = ({
  acceptedEpisodes,
  created,
  episodes,
  notificationType,
}: JoinedEpisodeRowsOptions) => {
  const accepted = HashSet.fromIterable(
    Array.map(acceptedEpisodes, ({ notificationId }) => notificationId),
  );
  const createdIds = HashSet.fromIterable(Array.map(created, ({ id }) => id));

  return Array.filterMap(
    episodes,
    (episode): Option.Option<ActivityEpisodeRow> =>
      HashSet.has(accepted, episode.id) && !HashSet.has(createdIds, episode.id)
        ? Option.some({ ...episode, notificationType })
        : Option.none(),
  );
};
