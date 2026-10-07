import type {
  DiscordEmulatorRouteContext,
  DiscordEmulatorState,
  EmulatedDiscordChannel,
  EmulatedDiscordRequest,
  EmulatedDiscordWebhook,
} from "#testFixtures/discordEmulator/types";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { computeChannelPermissions, hasPermissions } from "#services/discord/connect/permissions";
import { DISCORD_EMULATOR_APPS } from "#testFixtures/discordEmulator/apps";
import { DISCORD_EMULATOR_FAILURES, ensure } from "#testFixtures/discordEmulator/replies";
import {
  findChannel,
  findGuild,
  findMember,
  findWebhook,
  overwriteSource,
} from "#testFixtures/discordEmulator/state";

interface PermissionCheck {
  readonly state: DiscordEmulatorState;
  readonly channel: EmulatedDiscordChannel;
  readonly userId: string;
}

interface RequiredPermissionCheck extends PermissionCheck {
  readonly required: bigint;
}

interface WebhookThreadLookup {
  readonly state: DiscordEmulatorState;
  readonly channel: EmulatedDiscordChannel;
  readonly threadId: string;
}

export const authenticateBot = ({ auth }: EmulatedDiscordRequest) =>
  Either.fromOption(
    Array.findFirst(
      DISCORD_EMULATOR_APPS,
      ({ botToken }) => auth.scheme === "Bot" && auth.credential === botToken,
    ),
    () => DISCORD_EMULATOR_FAILURES.unauthorized,
  );

export const authenticateBasic = ({ auth }: EmulatedDiscordRequest) =>
  Either.fromOption(
    Array.findFirst(
      DISCORD_EMULATOR_APPS,
      ({ clientId, clientSecret }) =>
        auth.scheme === "Basic" && auth.credential === `${clientId}:${clientSecret}`,
    ),
    () => DISCORD_EMULATOR_FAILURES.invalidClient,
  );

export const botInGuild = ({ state, request, params }: DiscordEmulatorRouteContext) =>
  Either.gen(function* () {
    const app = yield* authenticateBot(request);
    const guild = yield* findGuild(state, params.guildId);

    yield* Either.mapLeft(
      findMember(state, { guildId: guild.id, userId: app.clientId }),
      () => DISCORD_EMULATOR_FAILURES.unknownGuild,
    );

    return { app, guild };
  });

export const channelPermissions = ({ state, channel, userId }: PermissionCheck) =>
  Either.match(findMember(state, { guildId: channel.guildId, userId }), {
    onLeft: () => 0n,
    onRight: ({ roleIds }) =>
      computeChannelPermissions({
        guildId: channel.guildId,
        ownerId: Option.map(
          Either.getRight(findGuild(state, channel.guildId)),
          ({ ownerId }) => ownerId,
        ),
        roles: Array.filter(state.roles, ({ guildId }) => guildId === channel.guildId),
        member: { userId, roleIds },
        overwrites: overwriteSource(state, channel).overwrites,
      }),
  });

export const requirePermissions = ({ required, ...check }: RequiredPermissionCheck) =>
  Either.gen(function* () {
    const granted = channelPermissions(check);

    yield* ensure(
      hasPermissions(granted, PermissionFlagsBits.ViewChannel),
      DISCORD_EMULATOR_FAILURES.missingAccess,
    );
    yield* ensure(hasPermissions(granted, required), DISCORD_EMULATOR_FAILURES.missingPermissions);

    return granted;
  });

export const botInChannel = (
  { state, request, params }: DiscordEmulatorRouteContext,
  required: bigint,
) =>
  Either.gen(function* () {
    const app = yield* authenticateBot(request);
    const channel = yield* findChannel(state, params.channelId);
    const granted = yield* requirePermissions({ state, channel, userId: app.clientId, required });

    return { app, channel, granted };
  });

export const tokenWebhook = ({ state, params }: DiscordEmulatorRouteContext) =>
  Either.gen(function* () {
    const webhook = yield* findWebhook(state, params.webhookId);

    yield* ensure(webhook.token === params.token, DISCORD_EMULATOR_FAILURES.invalidWebhookToken);

    return webhook;
  });

export const webhookThread = ({ state, channel, threadId }: WebhookThreadLookup) =>
  Either.filterOrLeft(
    findChannel(state, threadId),
    ({ parentId }) => Option.contains(parentId, channel.id),
    () => DISCORD_EMULATOR_FAILURES.unknownChannel,
  );

export const webhookTarget = (
  { state, request }: DiscordEmulatorRouteContext,
  webhook: EmulatedDiscordWebhook,
) =>
  Either.gen(function* () {
    const channel = yield* findChannel(state, webhook.channelId);
    const threadId = request.query.thread_id;

    if (threadId === undefined) return channel;

    return yield* webhookThread({ state, channel, threadId });
  });
