import { describe, expect, it } from "@effect/vitest";
import { InteractionResponseType, Routes } from "discord-api-types/v10";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { CONNECT_BOT_PERMISSIONS } from "#services/discord/connect/permissions";
import {
  DiscordGatewayBotSchema,
  DiscordIdentitySchema,
  DiscordRegisteredCommandSchema,
} from "#services/discord/connect/schema";
import { DiscordCreatedMessageSchema, DiscordOAuthTokenSchema } from "#services/discord/schema";
import { DiscordInteractionVerifier } from "#services/webhooks/discord";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
} from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const APP = DISCORD_EMULATOR_CONNECT_APP;

const BASIC = `Basic ${Buffer.from(`${APP.clientId}:${APP.clientSecret}`).toString("base64")}`;

const authorizeUrl = (scope: string) =>
  `https://discord.com/oauth2/authorize?${new URLSearchParams({
    client_id: APP.clientId,
    scope,
    permissions: CONNECT_BOT_PERMISSIONS.toString(),
    response_type: "code",
    redirect_uri: DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
    state: "state-1",
  })}`;

const exchange = (code: string) =>
  Effect.flatMap(emulatedRest, (rest) =>
    Effect.flatMap(
      rest.post({
        route: Routes.oauth2TokenExchange(),
        authorization: BASIC,
        form: {
          grant_type: "authorization_code",
          code,
          redirect_uri: DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
        },
      }),
      Schema.decodeUnknown(DiscordOAuthTokenSchema),
    ),
  );

describe("Discord emulator application routes", () => {
  it.scoped("installs the bot through the code grant and revokes the user token", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;

      const ada = yield* emulator.seedUser({ username: "ada", globalName: "Ada Lovelace" });
      const guild = yield* emulator.seedGuild({ name: "Acme", ownerId: ada.id });
      const grant = yield* emulator.authorize({
        authorizeUrl: authorizeUrl("bot applications.commands identify"),
        userId: ada.id,
        guildId: guild.id,
      });

      const token = yield* exchange(grant.code);
      const bearer = `Bearer ${Redacted.value(token.accessToken)}`;
      const installer = yield* Effect.flatMap(
        rest.get({ route: Routes.user(), authorization: bearer }),
        Schema.decodeUnknown(DiscordIdentitySchema),
      );
      const reused = yield* Effect.flip(exchange(grant.code));

      yield* rest.post({
        route: Routes.oauth2TokenRevocation(),
        authorization: BASIC,
        form: { token: Redacted.value(token.accessToken), token_type_hint: "access_token" },
      });

      const revoked = yield* Effect.flip(rest.get({ route: Routes.user(), authorization: bearer }));
      const bot = yield* rest.get({ route: Routes.guildMember(guild.id, APP.clientId) });

      expect(grant).toMatchObject({ state: "state-1", guildId: Option.some(guild.id) });
      expect(Option.map(token.guild, ({ id }) => id)).toStrictEqual(Option.some(guild.id));
      expect(installer).toMatchObject({ id: ada.id, username: "ada" });
      expect(reused).toMatchObject({ status: 400, code: "invalid_grant" });
      expect(revoked).toMatchObject({ status: 401 });
      expect(bot).toMatchObject({ user: { id: APP.clientId, bot: true } });
      expect(yield* emulator.tokens).toMatchObject([{ userId: ada.id, revoked: true }]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("identifies a person without touching a guild", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;

      const grace = yield* emulator.seedUser({ username: "grace" });
      const grant = yield* emulator.authorize({
        authorizeUrl: authorizeUrl("identify"),
        userId: grace.id,
      });

      const token = yield* exchange(grant.code);
      const wrongSecret = yield* Effect.flip(
        rest.post({
          route: Routes.oauth2TokenExchange(),
          authorization: `Basic ${Buffer.from(`${APP.clientId}:nope`).toString("base64")}`,
          form: { grant_type: "authorization_code", code: grant.code, redirect_uri: "x" },
        }),
      );

      expect(grant.guildId).toStrictEqual(Option.none());
      expect(token.guild).toStrictEqual(Option.none());
      expect(wrongSecret).toMatchObject({ status: 401, code: "invalid_client" });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("answers gateway/bot, leaves a guild and overwrites the global commands", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;
      const { guild } = yield* seedDiscordEmulatorGuild;

      const gateway = yield* Effect.flatMap(
        rest.get({ route: Routes.gatewayBot() }),
        Schema.decodeUnknown(DiscordGatewayBotSchema),
      );
      const commands = yield* Effect.flatMap(
        rest.put({
          route: Routes.applicationCommands(APP.clientId),
          body: [{ name: "reintersect", description: "Reintersect Connect", options: [] }],
        }),
        Schema.decodeUnknown(Schema.Array(DiscordRegisteredCommandSchema)),
      );
      const foreign = yield* Effect.flip(
        rest.put({ route: Routes.applicationCommands("404"), body: [] }),
      );

      yield* rest.delete({ route: Routes.userGuild(guild.id) });

      const left = yield* Effect.flip(rest.get({ route: Routes.guild(guild.id) }));

      expect(gateway).toMatchObject({ url: "wss://gateway.discord.gg", shards: 1 });
      expect(Array.map(commands, ({ name }) => name)).toStrictEqual(["reintersect"]);
      expect(foreign).toMatchObject({ status: 403, code: 50_001 });
      expect(left).toMatchObject({ status: 404, code: 10_004 });
      expect(yield* emulator.commands).toMatchObject([
        { applicationId: APP.clientId, name: "reintersect" },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("signs interactions the verifier accepts and records the responses", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const verifier = yield* DiscordInteractionVerifier;

      const rest = yield* emulatedRest;
      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;

      const ping = yield* emulator.interaction({ kind: "ping" });
      const command = yield* emulator.interaction({
        kind: "command",
        as: people.grace.id,
        channelId: channels.launch.id,
        name: "reintersect",
        options: [{ name: "status", type: 1 }],
      });

      const verifiedPing = yield* verifier.verify(ping.request);
      const verified = yield* verifier.verify(command.request);
      const callback = Routes.interactionCallback(command.id, command.token);
      const body = { type: InteractionResponseType.DeferredChannelMessageWithSource };

      yield* rest.post({ route: callback, authorization: "", body });

      const twice = yield* Effect.flip(rest.post({ route: callback, authorization: "", body }));

      const edited = yield* Effect.flatMap(
        rest.patch({
          route: Routes.webhookMessage(APP.clientId, command.token),
          authorization: "",
          body: { content: "Connected" },
        }),
        Schema.decodeUnknown(DiscordCreatedMessageSchema),
      );

      expect(verifiedPing).toMatchObject({ type: 1 });
      expect(verified).toMatchObject({
        type: 2,
        id: command.id,
        guild_id: guild.id,
        channel_id: channels.launch.id,
        member: { user: { id: people.grace.id, username: "grace" } },
        data: { name: "reintersect", options: [{ name: "status", type: 1 }] },
      });
      expect(twice).toMatchObject({ status: 400, code: 40_060 });
      expect(edited.channelId).toBe(channels.launch.id);
      expect(yield* emulator.interactionResponses).toStrictEqual([
        {
          kind: "callback",
          interactionId: Option.some(command.id),
          token: command.token,
          body,
        },
        {
          kind: "edit",
          interactionId: Option.some(command.id),
          token: command.token,
          body: { content: "Connected" },
        },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );
});
