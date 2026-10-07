import { describe, expect, it } from "@effect/vitest";
import { ChannelType, MessageFlags, PermissionFlagsBits, Routes } from "discord-api-types/v10";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import {
  DiscordConnectChannelSchema,
  DiscordCreatedForumPostSchema,
  DiscordWebhookSchema,
} from "#services/discord/connect/schema";
import { DiscordCreatedMessageSchema, DiscordThreadSchema } from "#services/discord/schema";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { permissionsOf } from "#testFixtures/discordEmulator/bits";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const BOT_ID = DISCORD_EMULATOR_CONNECT_APP.clientId;

const ActiveThreads = Schema.Struct({ threads: Schema.Array(DiscordThreadSchema) });

const anchored = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;

  const rest = yield* emulatedRest;
  const seeded = yield* seedDiscordEmulatorGuild;

  const anchor = yield* emulator.post({
    as: seeded.people.grace.id,
    channelId: seeded.channels.launch.id,
    content: "Can we ship?",
  });

  return { ...seeded, emulator, rest, anchor };
});

describe("Discord emulator threads", () => {
  it.scoped("starts one thread per message with the message's id", () =>
    Effect.gen(function* () {
      const { emulator, rest, guild, channels, anchor } = yield* anchored;

      const route = Routes.threads(channels.launch.id, anchor.id);
      const body = { name: "Ship it", auto_archive_duration: 1440 };

      const thread = yield* Effect.flatMap(
        rest.post({ route, body }),
        Schema.decodeUnknown(DiscordConnectChannelSchema),
      );
      const second = yield* Effect.flip(rest.post({ route, body }));

      const unnamed = yield* Effect.flip(
        rest.post({ route: Routes.threads(channels.launch.id, "404"), body }),
      );
      const active = yield* Effect.flatMap(
        rest.get({ route: Routes.guildActiveThreads(guild.id) }),
        Schema.decodeUnknown(ActiveThreads),
      );
      const source = yield* emulator.message(channels.launch.id, anchor.id);

      expect(thread).toMatchObject({
        id: anchor.id,
        type: ChannelType.PublicThread,
        parentId: Option.some(channels.launch.id),
        ownerId: Option.some(BOT_ID),
      });
      expect(second).toMatchObject({ status: 400, code: 160_004 });
      expect(unnamed).toMatchObject({ status: 404, code: 10_008 });
      expect(Array.map(active.threads, ({ id }) => id)).toStrictEqual([anchor.id]);
      expect(Option.map(source, ({ flags }) => flags)).toStrictEqual(
        Option.some(MessageFlags.HasThread),
      );
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("needs the thread permissions to start and to post", () =>
    Effect.gen(function* () {
      const { emulator, rest, bot, people, channels, anchor } = yield* anchored;

      const [roleId] = bot.roleIds;
      const thread = yield* emulator.startThread({
        as: people.grace.id,
        channelId: channels.launch.id,
        messageId: anchor.id,
        name: "Ship it",
      });
      const another = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "And then?",
      });

      yield* emulator.setRolePermissions({
        roleId,
        permissions: permissionsOf([
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
        ]),
      });
      yield* emulator.setOverwrites({
        channelId: channels.launch.id,
        overwrites: [
          {
            id: channels.launch.guildId,
            type: "role",
            deny: permissionsOf([
              PermissionFlagsBits.CreatePublicThreads,
              PermissionFlagsBits.SendMessagesInThreads,
            ]),
          },
        ],
      });

      const start = yield* Effect.flip(
        rest.post({
          route: Routes.threads(channels.launch.id, another.id),
          body: { name: "Next" },
        }),
      );
      const reply = yield* Effect.flip(
        rest.post({ route: Routes.channelMessages(thread.id), body: { content: "Yes" } }),
      );

      expect(start).toMatchObject({ status: 403, code: 50_013 });
      expect(reply).toMatchObject({ status: 403, code: 50_013 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("unarchives on send, refuses edits while archived and refuses a locked thread", () =>
    Effect.gen(function* () {
      const { emulator, rest, people, channels, anchor } = yield* anchored;

      const thread = yield* emulator.startThread({
        as: people.grace.id,
        channelId: channels.launch.id,
        messageId: anchor.id,
        name: "Ship it",
      });
      const webhook = yield* Effect.flatMap(
        rest.post({ route: Routes.channelWebhooks(channels.launch.id), body: { name: "Connect" } }),
        Schema.decodeUnknown(DiscordWebhookSchema),
      );
      const execute = (content: string) =>
        Effect.flatMap(
          rest.post({
            route: Routes.webhook(webhook.id, Redacted.value(webhook.token)),
            authorization: "",
            query: { wait: true, thread_id: thread.id },
            body: { content, username: "Ada Lovelace" },
          }),
          Schema.decodeUnknown(DiscordCreatedMessageSchema),
        );
      const archived = Effect.map(emulator.channel(thread.id), (found) =>
        Option.flatMap(found, (channel) => Option.map(channel.thread, (meta) => meta.archived)),
      );
      const first = yield* execute("Yes");

      yield* emulator.updateThread({ threadId: thread.id, archived: true });

      const edit = yield* Effect.flip(
        rest.patch({
          route: Routes.webhookMessage(webhook.id, Redacted.value(webhook.token), first.id),
          authorization: "",
          query: { thread_id: thread.id },
          body: { content: "Yes, today" },
        }),
      );
      const reaction = yield* Effect.flip(
        rest.put({
          route: Routes.channelMessageOwnReaction(thread.id, first.id, encodeURIComponent("👍")),
        }),
      );
      const whileArchived = yield* archived;

      yield* execute("Still yes");

      const afterSend = yield* archived;

      yield* emulator.updateThread({ threadId: thread.id, archived: true, locked: true });

      const locked = yield* Effect.flip(execute("Once more"));

      const unarchive = yield* Effect.flip(
        rest.patch({ route: Routes.channel(thread.id), body: { archived: false } }),
      );

      expect(edit).toMatchObject({ status: 400, code: 50_083 });
      expect(reaction).toMatchObject({ status: 400, code: 50_083 });
      expect(whileArchived).toStrictEqual(Option.some(true));
      expect(afterSend).toStrictEqual(Option.some(false));
      expect(locked).toMatchObject({ status: 400, code: 160_005 });
      expect(unarchive).toMatchObject({ status: 400, code: 160_005 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("lets the bot archive, rename and unarchive its own thread", () =>
    Effect.gen(function* () {
      const { rest, channels, anchor } = yield* anchored;

      const thread = yield* Effect.flatMap(
        rest.post({
          route: Routes.threads(channels.launch.id, anchor.id),
          body: { name: "Ship it" },
        }),
        Schema.decodeUnknown(DiscordConnectChannelSchema),
      );
      const patch = (body: unknown) =>
        Effect.flatMap(
          rest.patch({ route: Routes.channel(thread.id), body }),
          Schema.decodeUnknown(DiscordConnectChannelSchema),
        );

      const renamed = yield* patch({ name: "Shipped" });
      const archived = yield* patch({ archived: true });
      const frozen = yield* Effect.flip(patch({ name: "Too late" }));
      const revived = yield* patch({ archived: false, name: "Shipped again" });
      const textChannel = yield* Effect.flip(
        rest.patch({ route: Routes.channel(channels.launch.id), body: { name: "nope" } }),
      );

      expect(renamed.name).toStrictEqual(Option.some("Shipped"));
      expect(Option.map(archived.threadMetadata, (meta) => meta.archived)).toStrictEqual(
        Option.some(true),
      );
      expect(frozen).toMatchObject({ status: 400, code: 50_083 });
      expect(revived.name).toStrictEqual(Option.some("Shipped again"));
      expect(Option.map(revived.threadMetadata, (meta) => meta.archived)).toStrictEqual(
        Option.some(false),
      );
      expect(textChannel).toMatchObject({ status: 400, code: 50_024 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("creates a forum post as the bot with one id for thread and starter", () =>
    Effect.gen(function* () {
      const { emulator, rest, channels } = yield* anchored;

      const [urgent] = channels.triage.availableTags;
      const message = { content: "Reintersect is connected", allowed_mentions: { parse: [] } };

      const untagged = yield* Effect.flip(
        rest.post({
          route: Routes.threads(channels.triage.id),
          body: { name: "Connected", message, applied_tags: [] },
        }),
      );
      const post = yield* Effect.flatMap(
        rest.post({
          route: Routes.threads(channels.triage.id),
          body: { name: "Connected", message, applied_tags: [urgent.id] },
        }),
        Schema.decodeUnknown(DiscordCreatedForumPostSchema),
      );
      const text = yield* Effect.flip(
        rest.post({
          route: Routes.threads(channels.launch.id),
          body: { name: "Connected", message, applied_tags: [] },
        }),
      );

      expect(untagged).toMatchObject({ status: 400, code: 40_067 });
      expect(Option.map(post.message, ({ id }) => id)).toStrictEqual(Option.some(post.id));
      expect(text).toMatchObject({ status: 400, code: 50_024 });
      expect(yield* emulator.messages(post.id)).toMatchObject([
        { id: post.id, authorId: BOT_ID, content: "Reintersect is connected" },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );
});
