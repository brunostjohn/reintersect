import { describe, expect, it } from "@effect/vitest";
import { InteractionResponseType, MessageFlags, MessageType } from "discord-api-types/v10";
import { Array, Chunk, Effect, Option, Redacted, Stream } from "effect";
import {
  classifyDiscordDeliveryFailure,
  isDiscordArchivedThread,
  isDiscordUnknownWebhook,
} from "#services/discord/connect/classify";
import {
  CONNECT_BOT_PERMISSIONS,
  computeChannelPermissions,
  hasPermissions,
} from "#services/discord/connect/permissions";
import { DiscordConnect } from "#services/discord/connect/service";
import { Discord } from "#services/discord/service";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
  DISCORD_EMULATOR_IMPORT_APP,
} from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordGatewayEmulator } from "#testFixtures/discordEmulator/gateway";
import {
  DiscordEmulatorTestLayer,
  DiscordGatewayEmulatorTestLayer,
} from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";

const ALLOWED_MENTIONS = { users: [] };

describe("DiscordConnect against the emulator", () => {
  it.effect("installs through the consent flow and picks the channels it can post in", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const connect = yield* DiscordConnect;

      const ada = yield* emulator.seedUser({ username: "ada", globalName: "Ada Lovelace" });
      const acme = yield* emulator.seedGuild({ name: "Acme", ownerId: ada.id });
      const launch = yield* emulator.seedChannel({ guildId: acme.id, name: "launch" });
      const secret = yield* emulator.seedChannel({
        guildId: acme.id,
        name: "secret",
        overwrites: [{ id: acme.id, type: "role", deny: 1024n }],
      });

      const authorizeUrl = yield* connect.installUrl({
        state: "state-1",
        redirectUri: DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
        permissions: CONNECT_BOT_PERMISSIONS,
      });
      const { code } = yield* emulator.authorize({
        authorizeUrl,
        userId: ada.id,
        guildId: acme.id,
      });
      const { guild, installer } = yield* connect.exchangeInstallCode({
        code,
        redirectUri: DISCORD_EMULATOR_CONNECT_REDIRECT_URI,
      });

      const channels = yield* connect.guildChannels(guild.id);
      const roles = yield* connect.guildRoles(guild.id);
      const member = yield* connect.currentMember(guild.id);
      const postable = Array.filter(channels, ({ permissionOverwrites }) =>
        hasPermissions(
          computeChannelPermissions({
            guildId: guild.id,
            ownerId: guild.ownerId,
            roles,
            member: { userId: member.user.id, roleIds: member.roles },
            overwrites: permissionOverwrites,
          }),
          CONNECT_BOT_PERMISSIONS,
        ),
      );

      expect(guild).toMatchObject({ id: acme.id, name: "Acme" });
      expect(installer).toMatchObject({ id: ada.id, globalName: Option.some("Ada Lovelace") });
      expect(Array.map(channels, ({ id }) => id)).toStrictEqual([launch.id, secret.id]);
      expect(Array.map(postable, ({ id }) => id)).toStrictEqual([launch.id]);
      expect(yield* emulator.tokens).toMatchObject([{ userId: ada.id, revoked: true }]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.effect("relays a conversation through the webhook, a thread, reactions and pins", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const connect = yield* DiscordConnect;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const webhook = yield* connect.createWebhook({
        channelId: channels.launch.id,
        name: "Reintersect Connect",
      });
      const post = yield* connect.executeWebhook({
        webhook,
        username: "Ada Lovelace",
        avatarUrl: "https://cdn.reintersect.test/ada.png",
        content: "Can we ship?",
        allowedMentions: ALLOWED_MENTIONS,
      });
      const threadId = yield* connect.startThreadFromMessage({
        channelId: channels.launch.id,
        messageId: post.id,
        name: "Can we ship?",
        autoArchiveMinutes: 1440,
      });
      const reply = yield* connect.executeWebhook({
        webhook,
        threadId,
        username: "Grace Hopper",
        content: "Yes",
        allowedMentions: ALLOWED_MENTIONS,
      });

      yield* connect.editWebhookMessage({
        webhook,
        threadId,
        messageId: reply.id,
        content: "Yes, today",
        allowedMentions: ALLOWED_MENTIONS,
      });
      yield* connect.addOwnReaction({
        channelId: channels.launch.id,
        messageId: post.id,
        emoji: { name: "👍" },
      });
      yield* connect.pinMessage({ channelId: channels.launch.id, messageId: post.id });
      yield* connect.modifyThread({ threadId, archived: true });

      const archived = yield* Effect.flip(
        connect.editWebhookMessage({
          webhook,
          threadId,
          messageId: reply.id,
          content: "Too late",
          allowedMentions: ALLOWED_MENTIONS,
        }),
      );

      yield* connect.modifyThread({ threadId, archived: false });
      yield* connect.deleteWebhookMessage({ webhook, threadId, messageId: reply.id });

      const gone = yield* Effect.flip(
        connect.deleteWebhookMessage({ webhook, threadId, messageId: reply.id }),
      );
      const history = yield* connect.messages({ channelId: channels.launch.id, limit: 100 });

      expect(threadId).toBe(post.id);
      expect(isDiscordArchivedThread(archived)).toBe(true);
      expect(classifyDiscordDeliveryFailure(gone)).toMatchObject({ kind: "done" });
      expect(Array.map(history, ({ type }) => type)).toStrictEqual([
        MessageType.ChannelPinnedMessage,
        MessageType.Default,
      ]);
      expect(history[1]).toMatchObject({
        id: post.id,
        pinned: true,
        webhookId: Option.some(webhook.id),
        applicationId: Option.some(DISCORD_EMULATOR_CONNECT_APP.clientId),
        author: { username: "Ada Lovelace", bot: true },
      });
      expect(
        Array.map(history[1].reactions, ({ emoji, count }) => [emoji.name, count]),
      ).toStrictEqual([[Option.some("👍"), 1]]);
      expect(yield* emulator.messages(threadId)).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.effect("classifies the failures the delivery lane has to tell apart", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const connect = yield* DiscordConnect;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const webhook = yield* connect.createWebhook({
        channelId: channels.triage.id,
        name: "Connect",
      });
      const body = { webhook, username: "Ada Lovelace", allowedMentions: ALLOWED_MENTIONS };

      const untagged = yield* Effect.flip(
        connect.executeWebhook({ ...body, content: "Stuck", threadName: "Deploy" }),
      );
      const long = yield* Effect.flip(
        connect.executeWebhook({
          ...body,
          content: "x".repeat(2001),
          threadName: "Deploy",
          appliedTags: Array.map(channels.triage.availableTags, ({ id }) => id),
        }),
      );

      yield* emulator.failNext({ status: 429, retryAfterSeconds: 90, path: /^\/webhooks\// });

      const limited = yield* Effect.flip(
        connect.executeWebhook({ ...body, content: "Stuck", threadName: "Deploy" }),
      );

      yield* emulator.failNext({ status: 502, path: /^\/webhooks\// });

      const unavailable = yield* Effect.flip(
        connect.executeWebhook({ ...body, content: "Stuck", threadName: "Deploy" }),
      );

      yield* emulator.deleteWebhook(webhook.id);

      const unknown = yield* Effect.flip(
        connect.executeWebhook({ ...body, content: "Stuck", threadName: "Deploy" }),
      );
      const hidden = yield* Effect.flip(
        connect.createWebhook({ channelId: channels.secret.id, name: "Connect" }),
      );

      expect(classifyDiscordDeliveryFailure(untagged)).toStrictEqual({
        kind: "rowTerminal",
        code: "tag_required",
      });
      expect(classifyDiscordDeliveryFailure(long)).toStrictEqual({
        kind: "rowTerminal",
        code: "invalid_form_body",
      });
      expect(classifyDiscordDeliveryFailure(limited)).toMatchObject({ kind: "rateLimited" });
      expect(classifyDiscordDeliveryFailure(unavailable)).toMatchObject({ kind: "retryable" });
      expect(isDiscordUnknownWebhook(unknown)).toBe(true);
      expect(classifyDiscordDeliveryFailure(hidden)).toStrictEqual({
        kind: "peerTerminal",
        code: "missing_access",
      });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.effect("posts the notice as a forum post and answers interactions", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const connect = yield* DiscordConnect;

      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;

      const [idea] = channels.ideas.availableTags;
      const notice = yield* connect.createForumPost({
        channelId: channels.ideas.id,
        name: "Reintersect is connected",
        message: { content: "This channel is connected", allowedMentions: ALLOWED_MENTIONS },
        appliedTags: [idea.id],
      });
      const command = yield* emulator.interaction({
        kind: "command",
        as: people.ada.id,
        channelId: channels.launch.id,
        name: "reintersect",
      });

      yield* connect.interactionCallback({
        id: command.id,
        token: Redacted.make(command.token),
        body: {
          type: InteractionResponseType.DeferredChannelMessageWithSource,
          data: { flags: MessageFlags.Ephemeral },
        },
      });
      yield* connect.editOriginalInteractionResponse({
        token: Redacted.make(command.token),
        body: { content: "Connected" },
      });

      const registered = yield* connect.bulkOverwriteGlobalCommands([
        { name: "reintersect", description: "Reintersect Connect" },
      ]);

      yield* connect.leaveGuild(guild.id);

      const left = yield* Effect.flip(connect.guild(guild.id));

      expect(notice.messageId).toBe(notice.threadId);
      expect(Array.map(yield* emulator.interactionResponses, ({ kind }) => kind)).toStrictEqual([
        "callback",
        "edit",
      ]);
      expect(Array.map(registered, ({ name }) => name)).toStrictEqual(["reintersect"]);
      expect(classifyDiscordDeliveryFailure(left)).toStrictEqual({
        kind: "peerTerminal",
        code: "unknown_guild",
      });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.effect("serves the import bot through the same emulator", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const discord = yield* Discord;

      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;

      yield* emulator.installBot({
        guildId: guild.id,
        app: DISCORD_EMULATOR_IMPORT_APP,
        permissions: 8n,
      });
      yield* emulator.seedMessage({
        channelId: channels.secret.id,
        authorId: people.ada.id,
        content: "Admins read everything",
      });

      const members = yield* Stream.runCollect(discord.members(guild.id));
      const history = yield* Stream.runCollect(discord.messages({ channelId: channels.secret.id }));

      expect(Chunk.size(members)).toBe(5);
      expect(Chunk.toReadonlyArray(history)).toMatchObject([{ content: "Admins read everything" }]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.live("advertises the fake gateway to the service", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;
      const connect = yield* DiscordConnect;

      const advertised = yield* connect.gatewayBot;

      expect(advertised.url).toBe(gateway.url);
      expect(connect.gatewayUrl).toStrictEqual(Option.some(gateway.url));
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );
});
