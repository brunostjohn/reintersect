import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackToken } from "@reintersect/effect/services";
import { Slack } from "@reintersect/effect/services";
import { Effect, Match } from "effect";

const outcomeFor = (error: SlackApiError) =>
  Match.value(error.cause).pipe(
    Match.tag("SlackPlatformCause", ({ code }) =>
      Match.value(code).pipe(
        Match.when("not_in_channel", () => "not_in_channel" as const),
        Match.when("is_archived", () => "is_archived" as const),
        Match.when(
          (platformCode) => platformCode.startsWith("restricted_action"),
          () => "restricted" as const,
        ),
        Match.orElse(() => "failed" as const),
      ),
    ),
    Match.orElse(() => "failed" as const),
  );

export interface PostToSlackChannelOptions {
  readonly token: SlackToken;
  readonly slackChannelId: string;
  readonly text: string;
}

export const postToSlackChannel = Effect.fn("chatImport.slack.postToSlackChannel")(function* ({
  token,
  slackChannelId,
  text,
}: PostToSlackChannelOptions) {
  const slack = yield* Slack;

  return yield* slack.postMessage({ token, channelId: slackChannelId, text }).pipe(
    Effect.as("posted" as const),
    Effect.catchTags({
      SlackApiError: (error) => Effect.succeed(outcomeFor(error)),
      SlackRateLimitedError: () => Effect.succeed("failed" as const),
    }),
  );
});
