import { describe, expect, it } from "@effect/vitest";
import { PermissionFlagsBits, Routes } from "discord-api-types/v10";
import { Array, Effect, Option, Schema } from "effect";
import { DiscordConnectChannelSchema } from "#services/discord/connect/schema";
import { DiscordMessageSchema } from "#services/discord/messageSchema";
import {
  DiscordChannelSchema,
  DiscordGuildSchema,
  DiscordMemberSchema,
  DiscordRoleSchema,
} from "#services/discord/schema";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { discordEmulatorSnowflake } from "#testFixtures/discordEmulator/snowflake";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const BOT_ID = DISCORD_EMULATOR_CONNECT_APP.clientId;

const Messages = Schema.Array(DiscordMessageSchema);

const contents = (body: unknown) =>
  Effect.map(Schema.decodeUnknown(Messages)(body), (messages) =>
    Array.map(messages, ({ content }) => content),
  );

describe("Discord emulator REST", () => {
  it.scoped("serves the guild, its roles, channels and members to the installed bot", () =>
    Effect.gen(function* () {
      const rest = yield* emulatedRest;
      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;

      const found = yield* Effect.flatMap(
        rest.get({ route: Routes.guild(guild.id), query: { with_counts: true } }),
        Schema.decodeUnknown(DiscordGuildSchema),
      );
      const roles = yield* Effect.flatMap(
        rest.get({ route: Routes.guildRoles(guild.id) }),
        Schema.decodeUnknown(Schema.Array(DiscordRoleSchema)),
      );
      const listed = yield* Effect.flatMap(
        rest.get({ route: Routes.guildChannels(guild.id) }),
        Schema.decodeUnknown(Schema.Array(DiscordChannelSchema)),
      );
      const members = yield* Effect.flatMap(
        rest.get({ route: Routes.guildMembers(guild.id), query: { limit: 1000 } }),
        Schema.decodeUnknown(Schema.Array(DiscordMemberSchema)),
      );
      const bot = yield* Effect.flatMap(
        rest.get({ route: Routes.guildMember(guild.id, BOT_ID) }),
        Schema.decodeUnknown(DiscordMemberSchema),
      );

      expect(found).toMatchObject({ id: guild.id, name: "Acme" });
      expect(found.ownerId).toStrictEqual(Option.some(people.ada.id));
      expect(Array.map(roles, ({ name }) => name)).toStrictEqual([
        "@everyone",
        "Reintersect Connect",
      ]);
      expect(Array.map(listed, ({ name }) => name)).toHaveLength(5);
      expect(Array.map(members, ({ user }) => user.username).sort()).toStrictEqual([
        "Reintersect",
        "ada",
        "grace",
        "linus",
      ]);
      expect(bot.roles).toHaveLength(1);
      expect(Array.map(listed, ({ id }) => id)).toContain(channels.secret.id);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("answers unknown guilds, channels and messages with Discord's codes", () =>
    Effect.gen(function* () {
      const rest = yield* emulatedRest;
      const { channels } = yield* seedDiscordEmulatorGuild;

      const guild = yield* Effect.flip(rest.get({ route: Routes.guild("404") }));
      const channel = yield* Effect.flip(rest.get({ route: Routes.channel("404") }));

      const message = yield* Effect.flip(
        rest.get({ route: Routes.channelMessage(channels.launch.id, "404") }),
      );
      const route = yield* Effect.flip(rest.get({ route: "/nowhere" }));

      const anonymous = yield* Effect.flip(
        rest.get({ route: Routes.channel(channels.launch.id), authorization: "" }),
      );

      expect(guild).toMatchObject({ status: 404, code: 10_004 });
      expect(channel).toMatchObject({ status: 404, code: 10_003 });
      expect(message).toMatchObject({ status: 404, code: 10_008 });
      expect(route).toMatchObject({ status: 404, code: 0 });
      expect(anonymous).toMatchObject({ status: 401, code: 0 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("computes the bot's channel permissions from roles and overwrites", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;
      const { guild, channels } = yield* seedDiscordEmulatorGuild;

      const hidden = yield* Effect.flip(rest.get({ route: Routes.channel(channels.secret.id) }));

      yield* emulator.setOverwrites({
        channelId: channels.launch.id,
        overwrites: [{ id: BOT_ID, type: "member", deny: PermissionFlagsBits.SendMessages }],
      });

      const muted = yield* Effect.flip(
        rest.post({ route: Routes.channelMessages(channels.launch.id), body: { content: "hi" } }),
      );

      yield* emulator.setOverwrites({
        channelId: channels.secret.id,
        overwrites: [
          { id: guild.id, type: "role", deny: PermissionFlagsBits.ViewChannel },
          { id: BOT_ID, type: "member", allow: PermissionFlagsBits.ViewChannel },
        ],
      });

      const shown = yield* Effect.flatMap(
        rest.get({ route: Routes.channel(channels.secret.id) }),
        Schema.decodeUnknown(DiscordConnectChannelSchema),
      );

      expect(hidden).toMatchObject({ status: 403, code: 50_001 });
      expect(muted).toMatchObject({ status: 403, code: 50_013 });
      expect(shown.permissionOverwrites).toHaveLength(2);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("creates, edits, reads and deletes bot messages", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;
      const { people, channels } = yield* seedDiscordEmulatorGuild;

      const route = Routes.channelMessages(channels.launch.id);
      const asked = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });

      const created = yield* Effect.flatMap(
        rest.post({
          route,
          body: {
            content: `Yes <@${people.grace.id}> and <@${people.linus.id}>`,
            allowed_mentions: { parse: [], users: [people.grace.id], roles: [] },
            message_reference: { message_id: asked.id },
          },
        }),
        Schema.decodeUnknown(DiscordMessageSchema),
      );
      const edited = yield* Effect.flatMap(
        rest.patch({
          route: Routes.channelMessage(channels.launch.id, created.id),
          body: { content: "Shipping today", allowed_mentions: { parse: [] } },
        }),
        Schema.decodeUnknown(DiscordMessageSchema),
      );
      const foreign = yield* Effect.flip(
        rest.patch({
          route: Routes.channelMessage(channels.launch.id, asked.id),
          body: { content: "Not mine" },
        }),
      );

      yield* rest.delete({ route: Routes.channelMessage(channels.launch.id, created.id) });

      const gone = yield* Effect.flip(
        rest.get({ route: Routes.channelMessage(channels.launch.id, created.id) }),
      );

      expect(created.author.id).toBe(BOT_ID);
      expect(Array.map(created.mentions, ({ id }) => id)).toStrictEqual([people.grace.id]);
      expect(created.type).toBe(19);
      expect(edited.content).toBe("Shipping today");
      expect(foreign).toMatchObject({ status: 403, code: 50_005 });
      expect(gone).toMatchObject({ status: 404, code: 10_008 });
      expect(yield* contents(yield* rest.get({ route }))).toStrictEqual(["Can we ship?"]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("rejects oversized, empty and forum-level messages", () =>
    Effect.gen(function* () {
      const rest = yield* emulatedRest;
      const { channels } = yield* seedDiscordEmulatorGuild;

      const long = yield* Effect.flip(
        rest.post({
          route: Routes.channelMessages(channels.launch.id),
          body: { content: "x".repeat(2001) },
        }),
      );
      const empty = yield* Effect.flip(
        rest.post({ route: Routes.channelMessages(channels.launch.id), body: { content: "" } }),
      );
      const forum = yield* Effect.flip(
        rest.post({ route: Routes.channelMessages(channels.ideas.id), body: { content: "hi" } }),
      );

      expect(long).toMatchObject({ status: 400, code: 50_035 });
      expect(empty).toMatchObject({ status: 400, code: 50_006 });
      expect(forum).toMatchObject({ status: 400, code: 40_058 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("pages history newest first with after, before and limit", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;
      const { people, channels } = yield* seedDiscordEmulatorGuild;

      const route = Routes.channelMessages(channels.launch.id);
      const seeded = yield* Effect.forEach(Array.range(1, 5), (index) =>
        emulator.seedMessage({
          id: discordEmulatorSnowflake(Date.UTC(2026, 0, index)),
          channelId: channels.launch.id,
          authorId: people.ada.id,
          content: `message ${index}`,
        }),
      );

      const latest = yield* contents(yield* rest.get({ route, query: { limit: 2 } }));
      const after = yield* contents(
        yield* rest.get({ route, query: { after: seeded[0].id, limit: 2 } }),
      );
      const before = yield* contents(
        yield* rest.get({ route, query: { before: seeded[3].id, limit: 2 } }),
      );
      const both = yield* Effect.flip(
        rest.get({ route, query: { before: seeded[3].id, after: seeded[0].id } }),
      );

      expect(latest).toStrictEqual(["message 5", "message 4"]);
      expect(after).toStrictEqual(["message 3", "message 2"]);
      expect(before).toStrictEqual(["message 3", "message 2"]);
      expect(both).toMatchObject({ status: 400, code: 50_035 });
      expect(seeded[0].timestamp).toBe("2026-01-01T00:00:00.000Z");
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("injects failures and records every request", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const rest = yield* emulatedRest;
      const { channels } = yield* seedDiscordEmulatorGuild;

      const route = Routes.channelMessages(channels.launch.id);

      yield* emulator.failNext({ status: 503, method: "POST", path: /\/messages$/ });
      yield* emulator.failNext({ status: 429, retryAfterSeconds: 120, method: "GET" });

      const unavailable = yield* Effect.flip(rest.post({ route, body: { content: "first" } }));
      const limited = yield* Effect.flip(rest.get({ route }));

      yield* rest.post({ route, body: { content: "second" } });

      const requests = yield* emulator.requests;

      expect(unavailable).toMatchObject({ status: 503 });
      expect(limited).toMatchObject({ status: 429 });
      expect(Array.map(requests, ({ method, path }) => `${method} ${path}`)).toStrictEqual([
        `POST /channels/${channels.launch.id}/messages`,
        `GET /channels/${channels.launch.id}/messages`,
        `POST /channels/${channels.launch.id}/messages`,
      ]);
      expect(requests[2]).toMatchObject({
        auth: { scheme: "Bot", credential: DISCORD_EMULATOR_CONNECT_APP.botToken },
        body: { content: "second" },
      });
      expect(yield* emulator.messages(channels.launch.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );
});
