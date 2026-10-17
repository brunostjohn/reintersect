import type { CircleAgentEnabledOptions } from "#circleAgent/types";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

export const circleAgentEnabled = Effect.fn("circleAgent.enabled")(function* ({
  orgId,
  userId,
}: CircleAgentEnabledOptions) {
  const posthog = yield* PosthogService;

  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      posthog
        .isFeatureEnabled(CIRCLE_AGENT_FLAG, {
          distinctId: userId,
          groups: { organization: orgId },
        })
        .pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not evaluate the circle agent flag", cause).pipe(
              Effect.as(false),
            ),
          ),
        ),
  });
});
