import type { HttpServerRequest } from "@effect/platform";
import type {
  DiscordCommandInteraction,
  DiscordComponentInteraction,
} from "@reintersect/effect/schema";
import type { ChatChannelRef } from "#connect/chat/commands/index";
import type { AcceptedDiscordInteraction } from "./types";
import {
  DISCORD_DEFERRED_REPLY,
  DISCORD_DEFERRED_UPDATE,
  DISCORD_INTERACTION_COMMAND,
  DISCORD_INTERACTION_COMPONENT,
  DISCORD_INTERACTION_PING,
  DISCORD_PONG,
  discordEphemeralAck,
} from "@reintersect/effect/schema";
import { DiscordApi, DiscordInteractionVerifier } from "@reintersect/effect/services";
import { Array, BigInt, Duration, Effect, Match, Option, pipe } from "effect";
import {
  ChatCommandReply,
  chatCommandName,
  consumeChatWorkspaceBudget,
  resolveChatCommand,
} from "#connect/chat/commands/index";
import { discordCommandReply, replyToDiscordInteraction } from "./commandReplies";
import { answerDiscordComponent } from "./interactionComponents";

const DISCORD_ACCEPT_TIMEOUT = Duration.millis(2500);

const { ChannelType } = DiscordApi;

const THREAD_CHANNEL_TYPES: ReadonlyArray<number> = [
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
];

type ActingInteraction = DiscordCommandInteraction | DiscordComponentInteraction;

const connectedChannelId = ({ channel, channel_id }: ActingInteraction) =>
  pipe(
    Option.fromNullable(channel),
    Option.filter(({ type }) => Array.contains(THREAD_CHANNEL_TYPES, type)),
    Option.flatMap(({ parent_id }) => Option.fromNullable(parent_id)),
    Option.orElse(() => Option.fromNullable(channel_id)),
  );

const originOf = (interaction: ActingInteraction) =>
  Option.all({
    guildId: Option.fromNullable(interaction.guild_id),
    channelId: connectedChannelId(interaction),
    userId: Option.fromNullable(interaction.member?.user.id ?? interaction.user?.id),
  }).pipe(
    Option.map((origin) => ({
      ...origin,
      permissions: pipe(
        Option.fromNullable(interaction.member?.permissions),
        Option.flatMap(BigInt.fromString),
        Option.getOrElse(() => 0n),
      ),
    })),
  );

const ephemeralAck = (reply: ChatCommandReply) =>
  discordEphemeralAck(discordCommandReply(reply).content);

const deferral = ({ type }: ActingInteraction) =>
  type === DISCORD_INTERACTION_COMMAND ? DISCORD_DEFERRED_REPLY : DISCORD_DEFERRED_UPDATE;

export const acceptDiscordInteraction = Effect.fn("connect.discord.acceptInteraction")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const verifier = yield* DiscordInteractionVerifier;

  const interaction = yield* verifier.verify(request);
  const ignored = Option.none<AcceptedDiscordInteraction>();

  if (interaction.type === DISCORD_INTERACTION_PING)
    return { ack: DISCORD_PONG, accepted: ignored };

  const origin = originOf(interaction);

  if (Option.isNone(origin)) {
    return {
      ack: ephemeralAck(ChatCommandReply.Help({ channel: Option.none() })),
      accepted: ignored,
    };
  }

  yield* Effect.annotateCurrentSpan({ "discord.guild.id": origin.value.guildId });

  const allowed = yield* consumeChatWorkspaceBudget({
    provider: "discord",
    workspaceId: origin.value.guildId,
  });

  if (!allowed) return { ack: ephemeralAck(ChatCommandReply.RateLimited()), accepted: ignored };

  return {
    ack: deferral(interaction),
    accepted: Option.some<AcceptedDiscordInteraction>({ interaction, origin: origin.value }),
  };
}, Effect.timeout(DISCORD_ACCEPT_TIMEOUT));

const subcommandName = ({ data }: DiscordCommandInteraction) =>
  chatCommandName(
    pipe(
      Array.head(data.options),
      Option.map(({ name }) => name),
      Option.getOrElse(() => ""),
    ),
  );

export const answerDiscordInteraction = Effect.fn("connect.discord.answerInteraction")(function* ({
  interaction,
  origin,
}: AcceptedDiscordInteraction) {
  const channel: ChatChannelRef = {
    provider: "discord",
    workspaceId: origin.guildId,
    appId: interaction.application_id,
    channelId: origin.channelId,
  };
  const actor = { workspaceId: origin.guildId, externalUserId: origin.userId };

  yield* Match.value(interaction).pipe(
    Match.when({ type: DISCORD_INTERACTION_COMMAND }, (command) =>
      resolveChatCommand({ channel, command: subcommandName(command), actor }).pipe(
        Effect.catchTag("DbError", (error) =>
          Effect.logError("Failed to answer a Discord command", error).pipe(
            Effect.as(ChatCommandReply.CommandFailed()),
          ),
        ),
        Effect.flatMap((reply) => replyToDiscordInteraction({ token: command.token, reply })),
      ),
    ),
    Match.when({ type: DISCORD_INTERACTION_COMPONENT }, (component) =>
      answerDiscordComponent({ component, channel, actor, permissions: origin.permissions }),
    ),
    Match.exhaustive,
  );
});
