import type {
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import type { ChannelMembers } from "#chatImport/channels";
import { Slack } from "@reintersect/effect/services";
import { Duration, Effect, Schedule } from "effect";
import { SLACK_RATE_LIMIT_MAX_WAIT } from "#chatImport/constants";

const MEMBERS_RATE_LIMIT_RETRIES = 3;

type MembersError = SlackApiError | SlackRateLimitedError | SlackTokenInvalidError;

const MEMBERS_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(MEMBERS_RATE_LIMIT_RETRIES)),
  Schedule.intersect(Schedule.identity<MembersError>()),
  Schedule.modifyDelay(([, error], delay) =>
    error._tag === "SlackRateLimitedError"
      ? Duration.max(
          delay,
          Duration.min(Duration.millis(error.retryAfterMs), SLACK_RATE_LIMIT_MAX_WAIT),
        )
      : delay,
  ),
  Schedule.whileInput((error: MembersError) => error._tag === "SlackRateLimitedError"),
);

const UNKNOWN_MEMBERS: ChannelMembers = { memberSourceIds: [], membersUnknown: true };

interface ChannelMembersOptions {
  readonly token: SlackToken;
  readonly conversation: SlackConversation;
}

export const channelMembers = Effect.fn("chatImport.snapshotChannelMembers")(function* ({
  token,
  conversation,
}: ChannelMembersOptions) {
  const slack = yield* Slack;

  if (conversation.isArchived) return UNKNOWN_MEMBERS;

  return yield* slack.listConversationMembers({ token, channelId: conversation.id }).pipe(
    Effect.retry(MEMBERS_RETRY_SCHEDULE),
    Effect.map((memberSourceIds) => ({ memberSourceIds, membersUnknown: false })),
    Effect.catchTags({
      SlackApiError: ({ cause }) =>
        Effect.logWarning("Slack channel members are unknown", {
          channelId: conversation.id,
          cause: cause._tag,
        }).pipe(Effect.as(UNKNOWN_MEMBERS)),
      SlackRateLimitedError: ({ retryAfterMs }) =>
        Effect.logWarning("Slack channel members stayed rate limited", {
          channelId: conversation.id,
          retryAfterMs,
        }).pipe(Effect.as(UNKNOWN_MEMBERS)),
    }),
  );
});
