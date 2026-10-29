import type { RegateScope, RequestRegateOptions } from "./types.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Clock, Effect, Match } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { REGATE_STORY_SOURCES_JOB, STORY_REGATE_JOB_OPTIONS } from "./contract.ts";

export const scopeKey = (scope: RegateScope) =>
  Match.valueTags(scope, {
    circle: ({ teamId }) => `circle-${teamId}`,
    agentChat: ({ agentConversationId }) => `agentChat-${agentConversationId}`,
    story: ({ storyId }) => `story-${storyId}`,
  });

export const scheduleRegate = Effect.fn("stories.regate.schedule")(function* ({
  organizationId,
  scope,
}: RequestRegateOptions) {
  const schedule = yield* BackgroundJobs;

  const nowMs = yield* Clock.currentTimeMillis;
  const requestKey = createUlid(nowMs);

  yield* schedule(REGATE_STORY_SOURCES_JOB, {
    payload: { organizationId, scope, requestKey },
    idempotencyKey: `${organizationId}-${scopeKey(scope)}-${requestKey}`,
    ...STORY_REGATE_JOB_OPTIONS,
  });
});

const logRegateSkipped = ({ organizationId, scope }: RequestRegateOptions) =>
  Effect.logWarning(
    "Couldn't request a story regate; the nightly gate check retries mismatched source rows and gated audiences, not loose circle messages cited by workspace stories",
    { organizationId, scope: scope._tag },
  );

export const requestRegateQuietly = (options: RequestRegateOptions) =>
  scheduleRegate(options).pipe(
    Effect.catchTags({
      AddJobError: () => logRegateSkipped(options),
      GetQueueError: () => logRegateSkipped(options),
    }),
  );
