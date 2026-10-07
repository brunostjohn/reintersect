import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteHandler,
} from "#testFixtures/discordEmulator/types";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either } from "effect";
import { hasPermissions } from "#services/discord/connect/permissions";
import { botInChannel } from "#testFixtures/discordEmulator/access";
import {
  addReaction,
  hasReacted,
  parseEmoji,
  removeReaction,
  sameEmoji,
  setPinned,
} from "#testFixtures/discordEmulator/messages";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  NO_CONTENT,
} from "#testFixtures/discordEmulator/replies";
import { findMessage, transition } from "#testFixtures/discordEmulator/state";
import { editable } from "#testFixtures/discordEmulator/validation";

const MAX_DISTINCT_REACTIONS = 20;

const react: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, params } = context;
    const { app, channel, granted } = yield* botInChannel(
      context,
      PermissionFlagsBits.ReadMessageHistory,
    );
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });
    const emoji = yield* parseEmoji(params.emoji);

    const change = { message, emoji, userId: app.clientId };
    const present = Array.some(message.reactions, (reaction) => sameEmoji(reaction.emoji, emoji));

    yield* editable(channel);

    if (hasReacted(change)) return transition(state, NO_CONTENT);

    yield* ensure(
      present || hasPermissions(granted, PermissionFlagsBits.AddReactions),
      DISCORD_EMULATOR_FAILURES.missingPermissions,
    );
    yield* ensure(
      present || message.reactions.length < MAX_DISTINCT_REACTIONS,
      DISCORD_EMULATOR_FAILURES.maxReactions,
    );

    return { ...addReaction(state, change), value: NO_CONTENT };
  });

const unreact: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, params } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.ReadMessageHistory);
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });
    const emoji = yield* parseEmoji(params.emoji);

    const change = { message, emoji, userId: app.clientId };

    yield* editable(channel);

    if (!hasReacted(change)) return transition(state, NO_CONTENT);

    return { ...removeReaction(state, change), value: NO_CONTENT };
  });

const pinWith =
  (pinned: boolean): DiscordEmulatorRouteHandler =>
  (context) =>
    Either.gen(function* () {
      const { state, params } = context;
      const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.PinMessages);
      const message = yield* findMessage(state, {
        channelId: channel.id,
        messageId: params.messageId,
      });

      yield* editable(channel);

      if (message.pinned === pinned) return transition(state, NO_CONTENT);

      return {
        ...setPinned(state, { channel, message, pinned, actorId: app.clientId }),
        value: NO_CONTENT,
      };
    });

export const REACTION_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  {
    method: "PUT",
    path: "/channels/:channelId/messages/:messageId/reactions/:emoji/@me",
    handle: react,
  },
  {
    method: "DELETE",
    path: "/channels/:channelId/messages/:messageId/reactions/:emoji/@me",
    handle: unreact,
  },
  { method: "PUT", path: "/channels/:channelId/messages/pins/:messageId", handle: pinWith(true) },
  {
    method: "DELETE",
    path: "/channels/:channelId/messages/pins/:messageId",
    handle: pinWith(false),
  },
];
