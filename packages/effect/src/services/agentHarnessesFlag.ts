import { Effect } from "effect";
import { PosthogService } from "#services/posthog/index";
import { dev } from "#utils/dev";

export const AGENT_HARNESSES_FLAG = "agent-harnesses";

export interface AgentHarnessesEnabledOptions {
  readonly orgId: string;
  readonly userId: string;
}

export const agentHarnessesEnabled = Effect.fn("agentHarnesses.enabled")(function* ({
  orgId,
  userId,
}: AgentHarnessesEnabledOptions) {
  const posthog = yield* PosthogService;

  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      posthog
        .isFeatureEnabled(AGENT_HARNESSES_FLAG, {
          distinctId: userId,
          groups: { organization: orgId },
        })
        .pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not evaluate the agent harnesses rollout flag", cause).pipe(
              Effect.as(false),
            ),
          ),
        ),
  });
});
