import type { JSONContent } from "@tiptap/core";
import type { CircleChatStructuringActivity } from "#circleChat/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, HashSet, Option } from "effect";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";

export const RUN_STEER_CANDIDATE_RUNS = 5;

interface LiveRunIdsOptions {
  readonly postId: string;
  readonly teamId: string;
}

const liveRunIds = Effect.fn("circleChat.runSteer.liveRunIds")(function* ({
  postId,
  teamId,
}: LiveRunIdsOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const runs = yield* tx.run(
    builder.memberAgentConversation
      .where("initiatedFromPostId", "=", postId)
      .where("purpose", "=", "execute")
      .where("parentId", "IS", null)
      .where("deletedAt", "IS", null)
      .whereExists("sharedWithCircles", (share) => share.where("teamId", "=", teamId))
      .orderBy("createdAt", "desc")
      .limit(RUN_STEER_CANDIDATE_RUNS),
  );
  const states = yield* Array.match(runs, {
    onEmpty: () => Effect.succeed([]),
    onNonEmpty: (present) =>
      tx.run(
        builder.memberAgentConversationState.where(
          "id",
          "IN",
          Array.map(present, ({ id }) => id),
        ),
      ),
  });
  const live = HashSet.fromIterable(
    Array.filterMap(states, (state) =>
      Option.liftPredicate(state.id, () => isGenerationActive(state, now)),
    ),
  );

  return Array.filterMap(runs, ({ id }) => Option.liftPredicate(id, () => HashSet.has(live, id)));
});

export interface DeferRunSteerOptions {
  readonly postId: string | null;
  readonly teamId: string;
  readonly content: JSONContent;
  readonly activity: CircleChatStructuringActivity;
}

export const deferRunSteer = Effect.fn("circleChat.deferRunSteer")(function* ({
  postId,
  teamId,
  content,
  activity,
}: DeferRunSteerOptions) {
  const scheduler = yield* CircleChatStructuringScheduler;

  const target = Option.filter(Option.fromNullable(postId), () => !mentionsReintersect(content));
  const runIds = yield* Option.match(target, {
    onNone: () => Effect.succeed(Array.empty<string>()),
    onSome: (id) => liveRunIds({ postId: id, teamId }),
  });

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer_runs": runIds.length });
  yield* defer(...Array.map(runIds, (runId) => scheduler.steerRun({ runId, activity })));
});
