import type { HttpServerRequest } from "@effect/platform";
import type { SlackChannelConnection, SlackReply } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Slack, SlackEventVerifier } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { DbError } from "#errors/index";
import { markPeerDisconnected } from "./peers";
import { SLACK_DISCONNECT_CANCEL_ACTION, SLACK_DISCONNECT_CONFIRM_ACTION } from "./slackBlocks";
import { loadSlackChannelPeer } from "./slackCommandChannel";
import {
  disconnectCancelledReply,
  disconnectedReply,
  disconnectFailedReply,
  disconnectRefusedReply,
  helpReply,
} from "./slackCommandReplies";
import { consumeSlackTeamBudget, SLACK_REQUEST_TIMEOUT, slackPayloadError } from "./slackCommands";
import { finalizeSlackPeerDisconnect } from "./slackLifecycle";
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

  const allowed = yield* consumeSlackTeamBudget(interaction.value.team.id);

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
  reply: SlackReply,
) {
  const slack = yield* Slack;

  yield* slack
    .respond({
      responseUrl: interaction.response_url,
      message: { ...reply, replaceOriginal: true },
    })
    .pipe(
      Effect.catchTag("SlackApiError", (error) =>
        Effect.logWarning("Could not answer a Slack interaction", { causeTag: error.cause._tag }),
      ),
    );
});

interface MayDisconnectOptions {
  readonly channel: SlackChannelConnection;
  readonly slackTeamId: string;
  readonly slackUserId: string;
}

const mayDisconnect = Effect.fn("connect.slack.mayDisconnect")(function* ({
  channel,
  slackTeamId,
  slackUserId,
}: MayDisconnectOptions) {
  const slack = yield* Slack;

  if (slackUserId === channel.installation.installedBySlackUserId) return true;

  const unknownUser = (error: { readonly _tag: string }) =>
    Effect.logWarning("Could not read the Slack user's role", { causeTag: error._tag }).pipe(
      Effect.as(Option.none()),
    );
  const token = yield* openSlackBotToken({
    installationId: channel.installation.id,
    envelope: channel.installation.tokenEnvelope,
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

const captureDisconnected = Effect.fn("connect.slack.captureDisconnected")(
  function* (channel: SlackChannelConnection) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const creator = yield* Effect.transposeMapOption(channel.createdByMemberId, (id) =>
      db.member
        .findUnique({ where: { id }, select: { id: true, userId: true, organizationId: true } })
        .pipe(
          Effect.mapError(() => new DbError({ message: "Failed to load the connection creator" })),
        ),
    );

    yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
      analytics
        .forSubject({
          memberId: member.id,
          userId: member.userId,
          orgId: member.organizationId,
          circleId: Option.getOrUndefined(channel.hostTeamId),
        })
        .capture("circle_connection_disconnected", {
          $insert_id: `connect-slack-disconnected-${channel.peerId}`,
          target_connection_id: channel.connectionId,
          by: "peer",
          peer_kind: "slack",
          reason: "manual",
        }),
    );
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logWarning("Could not record the Slack disconnect", error),
  ),
);

const confirmDisconnect = Effect.fn("connect.slack.confirmDisconnect")(function* (
  interaction: SlackBlockActions,
  channel: SlackChannelConnection,
) {
  if (channel.state === "ended") return yield* replyTo(interaction, disconnectedReply(channel));

  const allowed = yield* mayDisconnect({
    channel,
    slackTeamId: interaction.team.id,
    slackUserId: interaction.user.id,
  });

  if (!allowed) {
    return yield* replyTo(
      interaction,
      disconnectRefusedReply(channel.installation.installedBySlackUserId),
    );
  }

  const disconnected = yield* markPeerDisconnected({ peerId: channel.peerId, by: "peer" });

  yield* replyTo(interaction, disconnectedReply(channel));

  if (!disconnected) return;

  yield* captureDisconnected(channel);
  yield* finalizeSlackPeerDisconnect({ peerId: channel.peerId, by: "peer" });
});

export const answerSlackInteraction = Effect.fn("connect.slack.answerInteraction")(
  function* (interaction: SlackBlockActions) {
    const clicked = Array.headNonEmpty(interaction.actions);
    const channel = yield* loadSlackChannelPeer({
      peerId: clicked.value,
      teamId: interaction.team.id,
      appId: interaction.api_app_id,
      channelId: interaction.channel.id,
    });
    const live = Option.filter(channel, ({ state }) => state === "live");

    yield* Effect.annotateCurrentSpan({ "slack.action": clicked.action_id });

    yield* Match.value(clicked.action_id).pipe(
      Match.when(SLACK_DISCONNECT_CONFIRM_ACTION, () =>
        Option.match(channel, {
          onNone: () => replyTo(interaction, helpReply(channel)),
          onSome: (found) => confirmDisconnect(interaction, found),
        }),
      ),
      Match.when(SLACK_DISCONNECT_CANCEL_ACTION, () =>
        replyTo(
          interaction,
          Option.match(live, {
            onNone: () => helpReply(channel),
            onSome: () => disconnectCancelledReply(),
          }),
        ),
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
          Effect.andThen(replyTo(interaction, disconnectFailedReply())),
        ),
      ),
    ),
);
