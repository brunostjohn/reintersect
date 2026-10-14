import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";

export interface DecisionPublishedOptions {
  readonly postId: string;
  readonly decisionId: string;
}

export const scheduleDecisionPublished = Effect.fn("circleChat.status.decisionPublished")(
  function* ({ postId, decisionId }: DecisionPublishedOptions) {
    const atMs = yield* Clock.currentTimeMillis;

    yield* scheduleStatusEventForPosts({
      postIds: [postId],
      event: { _tag: "DecisionPublished", decisionId },
      atMs,
    });
  },
  logAndIgnoreFailure({ label: "Couldn't schedule the Decided status for a published Decision" }),
);
