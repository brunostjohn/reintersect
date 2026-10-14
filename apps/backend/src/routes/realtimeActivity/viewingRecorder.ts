import type { CircleViewing } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { circleViewingKey } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export interface ViewingTransitions {
  readonly nextViewingAgentConversationId: string | null;
  readonly nextViewingCircle: CircleViewing | null;
  readonly nextViewingDmMemberId: string | null;
  readonly nextViewingPostId: string | null;
}

const changedTarget = (next: string | null, lastRecorded: string | null) =>
  Option.fromNullable(next).pipe(Option.filter((id) => id !== lastRecorded));

/**
 * Feeds resolved viewing targets into the member's recent activity. Each lane
 * latches the last recorded id on the connection, so a target that drops to
 * null (blur, hidden tab) and comes back is not recorded twice.
 */
export const recordViewingTransitions = Effect.fn("realtimeActivity.recordViewingTransitions")(
  function* (
    state: ConnectionState,
    {
      nextViewingAgentConversationId,
      nextViewingCircle,
      nextViewingDmMemberId,
      nextViewingPostId,
    }: ViewingTransitions,
  ) {
    const activity = yield* RecentActivity;

    yield* Option.match(changedTarget(nextViewingPostId, state.lastRecordedViewingPostId), {
      onNone: () => Effect.void,
      onSome: (postId) =>
        Effect.sync(() => {
          state.lastRecordedViewingPostId = postId;
        }).pipe(Effect.andThen(activity.record(state.memberId, { kind: "postViewed", postId }))),
    });

    yield* Option.match(changedTarget(nextViewingDmMemberId, state.lastRecordedDmMemberId), {
      onNone: () => Effect.void,
      onSome: (memberId) =>
        Effect.sync(() => {
          state.lastRecordedDmMemberId = memberId;
        }).pipe(Effect.andThen(activity.record(state.memberId, { kind: "dmViewed", memberId }))),
    });

    yield* Option.match(
      changedTarget(nextViewingAgentConversationId, state.lastRecordedAgentConversationId),
      {
        onNone: () => Effect.void,
        onSome: (conversationId) =>
          Effect.sync(() => {
            state.lastRecordedAgentConversationId = conversationId;
          }).pipe(
            Effect.andThen(
              activity.record(state.memberId, { kind: "agentConversationViewed", conversationId }),
            ),
          ),
      },
    );

    yield* Option.match(
      Option.fromNullable(nextViewingCircle).pipe(
        Option.filter((target) => circleViewingKey(target) !== state.lastRecordedCircleView),
      ),
      {
        onNone: () => Effect.void,
        onSome: ({ teamId, view }) =>
          Effect.sync(() => {
            state.lastRecordedCircleView = circleViewingKey({ teamId, view });
          }).pipe(
            Effect.andThen(activity.record(state.memberId, { kind: "circleViewed", teamId, view })),
          ),
      },
    );
  },
);
