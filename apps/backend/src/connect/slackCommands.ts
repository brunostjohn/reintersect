import type { HttpServerRequest } from "@effect/platform";
import { WebhookPayloadError } from "@reintersect/effect/errors";
import { SlackEventVerifier } from "@reintersect/effect/services";
import { Array, Duration, Effect, pipe, Schema, String } from "effect";
import {
  ChatCommandReply,
  chatCommandName,
  consumeChatWorkspaceBudget,
  resolveChatCommand,
} from "#connect/chat/commands/index";
import { slackCommandReply } from "./slackCommandReplies";

export const SLACK_REQUEST_TIMEOUT = Duration.millis(2500);

const SlackCommandFormSchema = Schema.Struct({
  team_id: Schema.String,
  api_app_id: Schema.String,
  channel_id: Schema.String,
  user_id: Schema.String,
  text: Schema.optionalWith(Schema.String, { default: () => "" }),
});

export const slackPayloadError = (reason: string) =>
  new WebhookPayloadError({ provider: "slack", reason });

const firstWord = (text: string) =>
  pipe(text, String.trim, String.split(/\s+/), Array.headNonEmpty, String.toLowerCase);

const ephemeral = (reply: ChatCommandReply) => ({
  response_type: "ephemeral" as const,
  ...slackCommandReply(reply),
});

export const handleSlackCommand = Effect.fn("connect.slack.command")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const verifier = yield* SlackEventVerifier;

  const form = yield* verifier.parseForm(request);
  const command = yield* Schema.decodeUnknown(SlackCommandFormSchema)(form).pipe(
    Effect.mapError(() => slackPayloadError("PayloadDidNotMatchSchema")),
  );
  const name = chatCommandName(firstWord(command.text));

  yield* Effect.annotateCurrentSpan({ "slack.command": name, "slack.team.id": command.team_id });

  const allowed = yield* consumeChatWorkspaceBudget({
    provider: "slack",
    workspaceId: command.team_id,
  });

  if (!allowed) return ephemeral(ChatCommandReply.RateLimited());

  const reply = yield* resolveChatCommand({
    channel: {
      provider: "slack",
      workspaceId: command.team_id,
      appId: command.api_app_id,
      channelId: command.channel_id,
    },
    command: name,
    actor: { workspaceId: command.team_id, externalUserId: command.user_id },
  });

  return ephemeral(reply);
}, Effect.timeout(SLACK_REQUEST_TIMEOUT));
