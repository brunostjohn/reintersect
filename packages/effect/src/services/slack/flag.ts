import { Effect } from "effect";
import { PosthogService } from "#services/posthog/index";
import { dev } from "#utils/dev";

export const SLACK_IMPORT_FLAG = "slack-import";

export interface SlackImportEnabledOptions {
  readonly organizationId: string;
  readonly userId: string;
}

export const slackImportEnabled = Effect.fn("slack.importFlag")(function* ({
  organizationId,
  userId,
}: SlackImportEnabledOptions) {
  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogService;

        return yield* posthog.isFeatureEnabled(SLACK_IMPORT_FLAG, {
          distinctId: userId,
          groups: { organization: organizationId },
        });
      }).pipe(
        Effect.catchTag("PosthogError", (error) =>
          Effect.logWarning("Could not evaluate the Slack import flag", error).pipe(
            Effect.as(false),
          ),
        ),
      ),
  });
});
