import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Schema } from "effect";
import { defineEffectMutator } from "#effect/client";
import { insertConversationSurface, surfaceTitle } from "#mutations/circleChat/surface";
import { adjustTeamHeadCounters } from "#mutations/circleState";
import { findLockedAccessiblePost } from "#mutations/lockedEntities";

export const AppConversationEngagementSignalSchema = Schema.Literal(
  "reaction",
  "dwell",
  "copy_link",
);

interface PromoteLockedAppConversationOptions {
  post: {
    readonly id: string;
    readonly title: ReadonlyJSONValue;
    readonly aiGeneratedTitle: string | null;
  };
  team: { readonly id: string };
  eventId: string;
  createdAt: number;
  promotedByMemberId: string;
}

export const promoteLockedAppConversation = Effect.fn("appConversation.promoteLocked.client")(
  function* ({
    post,
    team,
    eventId,
    createdAt,
    promotedByMemberId,
  }: PromoteLockedAppConversationOptions) {
    const tx = yield* TransactionService;

    yield* tx.mutate.teamMessageBoardEvent.insert({
      id: eventId,
      teamId: team.id,
      postId: post.id,
      sortPath: eventId,
      activitySortPath: eventId,
    });
    yield* tx.mutate.teamMessageBoardPost.update({
      id: post.id,
      promotedAt: createdAt,
      promotedByMemberId,
    });
    yield* adjustTeamHeadCounters({
      teamId: team.id,
      postDelta: 1,
      eventDelta: 1,
      activityId: eventId,
    });
    yield* insertConversationSurface({
      engaged: true,
      postId: post.id,
      teamId: team.id,
      ...surfaceTitle(post),
      createdAt,
      feedEventId: eventId,
      participantMemberIds: [promotedByMemberId],
    });
  },
);

export const appConversationClientMutators = {
  engage: defineEffectMutator(
    Schema.Struct({ postId: Schema.String, signal: AppConversationEngagementSignalSchema }),
    Effect.fn("appConversation.engage.client")(function* ({ args: { postId, signal }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const post = yield* findLockedAccessiblePost({ postId, ctx });
      const changed =
        post.appStreamId !== null && post.promotedAt === null && post.engagedAt === null;

      yield* tx.mutate.teamMessageBoardPost
        .update({ id: post.id, engagedAt: now })
        .pipe(Effect.when(() => changed));

      return { teamId: post.teamId, changed, signal };
    }),
  ),
};
