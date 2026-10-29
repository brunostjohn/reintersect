import type { SessionCtx } from "@reintersect/zero/helpers";
import { requestFindStoryThread } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import {
  STORY_COMPOSE_LIMIT,
  StoryFindThreadArgsSchema,
  StoryIdArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const STORY_COMPOSE_LIMIT_MESSAGE =
  "You're already finding a few threads. Wait for one to finish, then try again.";

const assertComposeRoom = Effect.fn("stories.assertComposeRoom.server")(function* (
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const inFlight = yield* tx.run(
    builder.story
      .where("organizationId", "=", ctx.orgId)
      .where("composeRequestedByMemberId", "=", ctx.memberId)
      .where("composeState", "IN", ["finding", "writing"])
      .where("dismissedAt", "IS", null)
      .limit(STORY_COMPOSE_LIMIT),
  );

  if (inFlight.length >= STORY_COMPOSE_LIMIT)
    return yield* new InvalidArgumentException({
      message: STORY_COMPOSE_LIMIT_MESSAGE,
      argumentName: "prompt",
    });
});

export const storyComposeServerMutators = {
  findThread: defineServerEffectMutator(
    StoryFindThreadArgsSchema,
    Effect.fn("stories.findThread.server")(function* ({ args: { storyId, prompt }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* assertComposeRoom(ctx);
      yield* storyClientMutators.findThread.effect({ args: { storyId, prompt }, ctx });

      const requestedAt = yield* Clock.currentTimeMillis;

      yield* defer(
        requestFindStoryThread({ storyId, requestedAt }),
        analytics.sessionFromCtx(ctx).capture("story_thread_requested", {
          story_id: storyId,
          retry: false,
          prompt_length: prompt.length,
        }),
      );
    }),
  ),
  retryCompose: defineServerEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.retryCompose.server")(function* ({ args: { storyId }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* assertComposeRoom(ctx);
      yield* storyClientMutators.retryCompose.effect({ args: { storyId }, ctx });

      const requestedAt = yield* Clock.currentTimeMillis;

      yield* defer(
        requestFindStoryThread({ storyId, requestedAt }),
        analytics
          .sessionFromCtx(ctx)
          .capture("story_thread_requested", { story_id: storyId, retry: true }),
      );
    }),
  ),
};
