import type { HttpServerRequest } from "@effect/platform";
import type { ConnectSlackCommandName } from "@reintersect/effect/services";
import type { SlackChannelConnection, SlackReply } from "./types";
import { WebhookPayloadError } from "@reintersect/effect/errors";
import { AnalyticsService, SlackEventVerifier } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Match, Option, pipe, Schema, String } from "effect";
import { consumeConnectBudget } from "./rateLimit";
import { loadSlackChannelConnection } from "./slackCommandChannel";
import {
  disconnectConfirmReply,
  helpReply,
  linkReply,
  rateLimitedReply,
  statusReply,
} from "./slackCommandReplies";

export const SLACK_REQUEST_TIMEOUT = Duration.millis(2500);

const SLACK_TEAM_RATE_LIMIT = 30;

const SLACK_TEAM_RATE_WINDOW = Duration.minutes(1);

const SlackSubcommandSchema = Schema.Literal("help", "status", "link", "disconnect");

const SlackCommandFormSchema = Schema.Struct({
  team_id: Schema.String,
  api_app_id: Schema.String,
  channel_id: Schema.String,
  user_id: Schema.String,
  text: Schema.optionalWith(Schema.String, { default: () => "" }),
});

export const consumeSlackTeamBudget = (teamId: string) =>
  consumeConnectBudget({
    key: `connect::slack-team::${teamId}`,
    limit: SLACK_TEAM_RATE_LIMIT,
    window: SLACK_TEAM_RATE_WINDOW,
  }).pipe(
    Effect.as(true),
    Effect.catchTag("RateLimitError", () => Effect.succeed(false)),
  );

export const slackPayloadError = (reason: string) =>
  new WebhookPayloadError({ provider: "slack", reason });

const commandName = (text: string) => {
  const word = pipe(text, String.trim, String.split(/\s+/), Array.headNonEmpty, String.toLowerCase);

  return Option.getOrElse(
    Schema.decodeUnknownOption(SlackSubcommandSchema)(word === "" ? "help" : word),
    () => "unknown" as const,
  );
};

const liveChannel = (channel: Option.Option<SlackChannelConnection>) =>
  Option.filter(channel, ({ state }) => state === "live");

const answer = (command: ConnectSlackCommandName, channel: Option.Option<SlackChannelConnection>) =>
  Match.value(command).pipe(
    Match.withReturnType<SlackReply>(),
    Match.when("status", () => statusReply(channel)),
    Match.when("link", () =>
      Option.match(liveChannel(channel), { onNone: () => helpReply(channel), onSome: linkReply }),
    ),
    Match.when("disconnect", () =>
      Option.match(liveChannel(channel), {
        onNone: () => helpReply(channel),
        onSome: disconnectConfirmReply,
      }),
    ),
    Match.orElse(() => helpReply(channel)),
  );

interface CaptureCommandOptions {
  readonly channel: SlackChannelConnection;
  readonly command: ConnectSlackCommandName;
  readonly teamId: string;
  readonly slackUserId: string;
}

const captureCommand = Effect.fn("connect.slack.captureCommand")(function* ({
  channel,
  command,
  teamId,
  slackUserId,
}: CaptureCommandOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics
    .forSubject({
      userId: `connect-slack:${hashSecret(`${teamId}:${slackUserId}`)}`,
      orgId: Option.getOrUndefined(channel.hostOrganizationId),
      circleId: Option.getOrUndefined(channel.hostTeamId),
    })
    .capture("connect_slack_command_used", { target_connection_id: channel.connectionId, command });
});

const ephemeral = (reply: SlackReply) => ({ response_type: "ephemeral" as const, ...reply });

export const handleSlackCommand = Effect.fn("connect.slack.command")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const verifier = yield* SlackEventVerifier;

  const form = yield* verifier.parseForm(request);
  const command = yield* Schema.decodeUnknown(SlackCommandFormSchema)(form).pipe(
    Effect.mapError(() => slackPayloadError("PayloadDidNotMatchSchema")),
  );
  const name = commandName(command.text);

  yield* Effect.annotateCurrentSpan({ "slack.command": name, "slack.team.id": command.team_id });

  const allowed = yield* consumeSlackTeamBudget(command.team_id);

  if (!allowed) return ephemeral(rateLimitedReply());

  const channel = yield* loadSlackChannelConnection({
    teamId: command.team_id,
    appId: command.api_app_id,
    channelId: command.channel_id,
  });

  yield* Effect.transposeMapOption(liveChannel(channel), (connected) =>
    captureCommand({
      channel: connected,
      command: name,
      teamId: command.team_id,
      slackUserId: command.user_id,
    }),
  );

  return ephemeral(answer(name, channel));
}, Effect.timeout(SLACK_REQUEST_TIMEOUT));
