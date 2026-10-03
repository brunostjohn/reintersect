import { BackgroundJobs } from "@reintersect/background-jobs";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import {
  ConfirmSlackCirclesArgsSchema,
  slackImportClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Effect, HashMap, HashSet, Option, Predicate, pipe } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { isEmoji } from "#mutations/server/team";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "#slackImport/jobOptions";
import { defineServerEffectMutator } from "#zero/effect/server";

type ConfirmSlackCirclesArgs = typeof ConfirmSlackCirclesArgsSchema.Type;

interface ProposalChannel {
  readonly id: string;
  readonly groupId: string | null;
  readonly decision: string;
  readonly needsReview: boolean;
}

interface ProposalGroup {
  readonly id: string;
  readonly isGeneral: boolean;
}

interface ReviewChangesOptions {
  readonly proposalChannels: ReadonlyArray<ProposalChannel>;
  readonly proposalGroups: ReadonlyArray<ProposalGroup>;
  readonly groups: ConfirmSlackCirclesArgs["groups"];
  readonly folds: ConfirmSlackCirclesArgs["folds"];
}

const reviewChanges = ({
  proposalChannels,
  proposalGroups,
  groups,
  folds,
}: ReviewChangesOptions) => {
  const placedGroupIds = HashMap.fromIterable([
    ...Array.flatMap(groups, ({ groupId, channelIds }) =>
      Array.map(channelIds, (channelId) => [channelId, groupId] as const),
    ),
    ...Array.map(folds, ({ channelId, groupId }) => [channelId, groupId] as const),
  ]);
  const proposalGroupIds = HashSet.fromIterable(Array.map(proposalGroups, ({ id }) => id));
  const confirmedGroupIds = HashSet.fromIterable(Array.map(groups, ({ groupId }) => groupId));
  const groupsWithPlacedChannels = pipe(
    proposalChannels,
    Array.filter(({ id }) => HashMap.has(placedGroupIds, id)),
    Array.filterMap(({ groupId }) => Option.fromNullable(groupId)),
    HashSet.fromIterable,
  );
  const [worthALookMoved, worthALookKept] = pipe(
    proposalChannels,
    Array.filter(({ needsReview }) => needsReview),
    Array.partition(({ id, groupId }) =>
      Option.exists(HashMap.get(placedGroupIds, id), (placedGroupId) => placedGroupId === groupId),
    ),
  );

  return {
    worth_a_look_shown: worthALookMoved.length + worthALookKept.length,
    worth_a_look_moved: worthALookMoved.length,
    worth_a_look_kept: worthALookKept.length,
    merges: Array.filter(
      proposalGroups,
      ({ id, isGeneral }) =>
        !(isGeneral || HashSet.has(confirmedGroupIds, id)) &&
        HashSet.has(groupsWithPlacedChannels, id),
    ).length,
    circles_created_from_selection: Array.filter(
      groups,
      ({ groupId }) => !HashSet.has(proposalGroupIds, groupId),
    ).length,
    brought_back: Array.filter(
      proposalChannels,
      ({ id, decision }) => decision === "skip" && HashMap.has(placedGroupIds, id),
    ).length,
  };
};

export const slackImportServerMutators = {
  confirmCircles: defineServerEffectMutator(
    ConfirmSlackCirclesArgsSchema,
    Effect.fn("slackImport.confirmCircles.server")(function* ({
      args: { importId, createdAt: rawCreatedAt, groups, folds, skippedChannelIds },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;

      yield* Effect.fail(
        new InvalidArgumentException({
          message: "Each new Circle needs one emoji.",
          argumentName: "groups",
        }),
      ).pipe(
        Effect.when(() =>
          Array.some(groups, ({ emoji, target }) => target._tag === "create" && !isEmoji(emoji)),
        ),
      );

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      const { proposalChannels, proposalGroups, skippedChannels } =
        yield* slackImportClientMutators.confirmCircles.effect({
          args: { importId, createdAt, groups, folds, skippedChannelIds },
          ctx,
        });

      yield* schedule("slack-import-create-circles", {
        payload: { importId },
        idempotencyKey: `${importId}-circles`,
        attempts: SLACK_IMPORT_JOB_ATTEMPTS,
        backoff: SLACK_IMPORT_JOB_BACKOFF,
      }).pipe(defer);

      const [mergedGroups, keptGroups] = Array.partition(
        groups,
        ({ channelIds }) => channelIds.length === 1,
      );
      const proposedSkipIds = pipe(
        proposalChannels,
        Array.filter(({ decision }) => decision === "skip"),
        Array.map(({ id }) => id),
        HashSet.fromIterable,
      );
      const inactiveSkips = Array.filter(
        skippedChannels,
        ({ skipReason }) => skipReason === "inactive",
      );

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("slack_import_circles_confirmed", {
          $insert_id: `slack-import-circles-confirmed-${importId}`,
          import_id: importId,
          kept: keptGroups.length,
          merged: Array.flatMap(mergedGroups, ({ channelIds }) => channelIds).length,
          skipped: skippedChannelIds.length,
          folded: folds.length,
          circles_to_create: Array.filter(groups, ({ target }) => target._tag === "create").length,
          skipped_inactive: inactiveSkips.length,
          suggestions_accepted: Array.filter(
            skippedChannels,
            ({ id, skipReason }) =>
              (skipReason === "inactive" || skipReason === "botFeed") &&
              !HashSet.has(proposedSkipIds, id),
          ).length,
          probed: Array.filter(proposalChannels, ({ activityProbedAt }) =>
            Predicate.isNotNullable(activityProbedAt),
          ).length,
          ...reviewChanges({ proposalChannels, proposalGroups, groups, folds }),
        }),
      );
    }),
  ),
};
