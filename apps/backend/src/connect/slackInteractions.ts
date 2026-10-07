import type { HttpServerRequest } from "@effect/platform";
import type { ChatChannelConnection } from "#connect/chat/commands/index";
import { PrismaService } from "@reintersect/database";
import { Slack, SlackEventVerifier } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import {
  ChatCommandReply,
  cancelledReply,
  captureChatDisconnected,
  consumeChatWorkspaceBudget,
  disconnectChatChannel,
  forgetChatPerson,
  liveChannel,
  loadChatChannelPeer,
} from "#connect/chat/commands/index";
import { finalizeChatPeerDisconnect } from "#connect/chat/lifecycle";
import { DbError } from "#errors/index";
import {
  SLACK_DISCONNECT_CANCEL_ACTION,
  SLACK_DISCONNECT_CONFIRM_ACTION,
  SLACK_FORGET_CANCEL_ACTION,
  SLACK_FORGET_CONFIRM_ACTION,
} from "./slackBlocks";
import { slackCommandReply } from "./slackCommandReplies";
import { SLACK_REQUEST_TIMEOUT, slackPayloadError } from "./slackCommands";
import { openSlackBotToken } from "./slackToken";

const SlackInteractionFormSchema = Schema.Struct({ payload: Schema.parseJson() });

const SlackBlockActionsSchema = Schema.Struct({
  type: Schema.Literal("block_actions"),
  api_app_id: Schema.String,
  team: Schema.Struct({ id: Schema.String }),
  user: Schema.Struct({ id: Schema.String }),
  channel: Schema.Struct({ id: Schema.String }),
  response_url: Schema.String,
  actions: Schema.NonEmptyArray(
    Schema.Struct({
      action_id: Schema.String,
      value: Schema.optionalWith(Schema.String, { default: () => "" }),
    }),
  ),
});

export type SlackBlockActions = Schema.Schema.Type<typeof SlackBlockActionsSchema>;

export const acceptSlackInteraction = Effect.fn("connect.slack.interaction")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const verifier = yield* SlackEventVerifier;

  const form = yield* verifier.parseForm(request);
  const { payload } = yield* Schema.decodeUnknown(SlackInteractionFormSchema)(form).pipe(
    Effect.mapError(() => slackPayloadError("InvalidJson")),
  );
  const interaction = Schema.decodeUnknownOption(SlackBlockActionsSchema)(payload);

  if (Option.isNone(interaction)) {
    yield* Effect.logInfo("Ignored an unsupported Slack interaction");

    return Option.none<SlackBlockActions>();
  }

  const allowed = yield* consumeChatWorkspaceBudget({
    provider: "slack",
    workspaceId: interaction.value.team.id,
  });

  if (!allowed) {
    yield* Effect.logWarning("Rate limited a Slack interaction", {
      slackTeamId: interaction.value.team.id,
    });

    return Option.none<SlackBlockActions>();
  }

  return interaction;
}, Effect.timeout(SLACK_REQUEST_TIMEOUT));

const replyTo = Effect.fn("connect.slack.replyToInteraction")(function* (
  interaction: SlackBlockActions,
  reply: ChatCommandReply,
) {
  const slack = yield* Slack;

  yield* slack
    .respond({
      responseUrl: interaction.response_url,
      message: { ...slackCommandReply(reply), replaceOriginal: true },
    })
    .pipe(
      Effect.catchTag("SlackApiError", (error) =>
        Effect.logWarning("Could not answer a Slack interaction", { causeTag: error.cause._tag }),
      ),
    );
});

interface MayDisconnectOptions {
  readonly channel: ChatChannelConnection;
  readonly slackTeamId: string;
  readonly slackUserId: string;
}

const mayDisconnect = Effect.fn("connect.slack.mayDisconnect")(function* ({
  channel,
  slackTeamId,
  slackUserId,
}: MayDisconnectOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  if (slackUserId === channel.installation.installedByExternalUserId) return true;

  const unknownUser = (error: { readonly _tag: string }) =>
    Effect.logWarning("Could not read the Slack user's role", { causeTag: error._tag }).pipe(
      Effect.as(Option.none()),
    );
  const secret = yield* db.connectChatInstallationSecret
    .findUnique({
      where: { installationId: channel.installation.id },
      select: { tokenEnvelope: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the Slack bot token" })));
  const token = yield* openSlackBotToken({
    installationId: channel.installation.id,
    envelope: Option.fromNullable(secret?.tokenEnvelope),
  });
  const user = yield* Effect.transposeMapOption(token, (opened) =>
    slack.userInfo({ token: opened, userId: slackUserId }),
  ).pipe(
    Effect.catchTags({
      SlackApiError: unknownUser,
      SlackTokenInvalidError: unknownUser,
      SlackRateLimitedError: unknownUser,
    }),
  );

  return Option.exists(
    user,
    (found) =>
      found.teamId === slackTeamId && (found.isAdmin || found.isOwner || found.isPrimaryOwner),
  );
});

const confirmDisconnect = Effect.fn("connect.slack.confirmDisconnect")(function* (
  interaction: SlackBlockActions,
  channel: ChatChannelConnection,
) {
  const outcome = yield* disconnectChatChannel({
    channel,
    allowed: mayDisconnect({
      channel,
      slackTeamId: interaction.team.id,
      slackUserId: interaction.user.id,
    }),
  });

  yield* replyTo(interaction, outcome.reply);

  if (!outcome.disconnected) return;

  yield* captureChatDisconnected(channel);
  yield* finalizeChatPeerDisconnect({
    peer: { id: channel.peerId, kind: channel.provider },
    by: "peer",
  });
});

const confirmForget = Effect.fn("connect.slack.confirmForget")(function* (
  interaction: SlackBlockActions,
  channel: ChatChannelConnection,
) {
  const reply = yield* forgetChatPerson({
    channel,
    actor: { workspaceId: interaction.team.id, externalUserId: interaction.user.id },
  });

  yield* replyTo(interaction, reply);
});

const failureReply = (actionId: string) =>
  Match.value(actionId).pipe(
    Match.withReturnType<ChatCommandReply>(),
    Match.whenOr(SLACK_FORGET_CONFIRM_ACTION, SLACK_FORGET_CANCEL_ACTION, () =>
      ChatCommandReply.ForgetFailed(),
    ),
    Match.orElse(() => ChatCommandReply.DisconnectFailed()),
  );

export const answerSlackInteraction = Effect.fn("connect.slack.answerInteraction")(
  function* (interaction: SlackBlockActions) {
    const clicked = Array.headNonEmpty(interaction.actions);
    const channel = yield* loadChatChannelPeer({
      provider: "slack",
      peerId: clicked.value,
      workspaceId: interaction.team.id,
      appId: interaction.api_app_id,
      channelId: interaction.channel.id,
    });
    const help = () => replyTo(interaction, ChatCommandReply.Help({ channel }));

    yield* Effect.annotateCurrentSpan({ "slack.action": clicked.action_id });

    yield* Match.value(clicked.action_id).pipe(
      Match.when(SLACK_DISCONNECT_CONFIRM_ACTION, () =>
        Option.match(channel, {
          onNone: help,
          onSome: (found) => confirmDisconnect(interaction, found),
        }),
      ),
      Match.when(SLACK_DISCONNECT_CANCEL_ACTION, () =>
        replyTo(interaction, cancelledReply(channel, ChatCommandReply.DisconnectCancelled())),
      ),
      Match.when(SLACK_FORGET_CONFIRM_ACTION, () =>
        Option.match(liveChannel(channel), {
          onNone: help,
          onSome: (found) => confirmForget(interaction, found),
        }),
      ),
      Match.when(SLACK_FORGET_CANCEL_ACTION, () =>
        replyTo(interaction, cancelledReply(channel, ChatCommandReply.ForgetCancelled())),
      ),
      Match.orElse(() =>
        Effect.logInfo("Ignored an unknown Slack action", { actionId: clicked.action_id }),
      ),
    );
  },
  (effect, interaction) =>
    effect.pipe(
      Effect.catchTag("DbError", (error) =>
        Effect.logError("Failed to answer a Slack interaction", error).pipe(
          Effect.andThen(
            replyTo(interaction, failureReply(Array.headNonEmpty(interaction.actions).action_id)),
          ),
        ),
      ),
    ),
);
