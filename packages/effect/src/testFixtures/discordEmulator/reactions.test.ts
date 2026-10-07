import { describe, expect, it } from "@effect/vitest";
import { MessageType, PermissionFlagsBits, Routes } from "discord-api-types/v10";
import { Array, Effect, Option } from "effect";
import { CONNECT_BOT_PERMISSIONS } from "#services/discord/connect/permissions";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const BOT_ID = DISCORD_EMULATOR_CONNECT_APP.clientId;

const MAX_DISTINCT_REACTIONS = 20;

const anchored = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;

  const rest = yield* emulatedRest;
  const seeded = yield* seedDiscordEmulatorGuild;

  const anchor = yield* emulator.post({
    as: seeded.people.grace.id,
    channelId: seeded.channels.launch.id,
    content: "Can we ship?",
  });
  const reactionRoute = (emoji: string) =>
    Routes.channelMessageOwnReaction(seeded.channels.launch.id, anchor.id, emoji);

  return { ...seeded, emulator, rest, anchor, reactionRoute };
});

describe("Discord emulator reactions and pins", () => {
  it.scoped("adds and removes the bot's unicode and custom reactions", () =>
    Effect.gen(function* () {
      const { emulator, rest, people, channels, anchor, reactionRoute } = yield* anchored;

      yield* emulator.react({
        as: people.linus.id,
        channelId: channels.launch.id,
        messageId: anchor.id,
        emoji: "👍",
      });
      yield* rest.put({ route: reactionRoute(encodeURIComponent("👍")) });
      yield* rest.put({ route: reactionRoute(encodeURIComponent("👍")) });
      yield* rest.put({ route: reactionRoute("party:123456789") });

      const added = yield* emulator.reactions(channels.launch.id, anchor.id);

      yield* rest.delete({ route: reactionRoute(encodeURIComponent("👍")) });
      yield* rest.delete({ route: reactionRoute(encodeURIComponent("👍")) });

      const removed = yield* emulator.reactions(channels.launch.id, anchor.id);

      expect(added).toStrictEqual([
        { emoji: { id: Option.none(), name: "👍" }, userIds: [people.linus.id, BOT_ID] },
        { emoji: { id: Option.some("123456789"), name: "party" }, userIds: [BOT_ID] },
      ]);
      expect(removed).toStrictEqual([
        { emoji: { id: Option.none(), name: "👍" }, userIds: [people.linus.id] },
        { emoji: { id: Option.some("123456789"), name: "party" }, userIds: [BOT_ID] },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("caps a message at twenty distinct reactions", () =>
    Effect.gen(function* () {
      const { emulator, rest, people, channels, anchor, reactionRoute } = yield* anchored;

      yield* Effect.forEach(Array.range(1, MAX_DISTINCT_REACTIONS), (index) =>
        emulator.react({
          as: people.linus.id,
          channelId: channels.launch.id,
          messageId: anchor.id,
          emoji: `emoji${index}:${index}`,
        }),
      );

      const overflow = yield* Effect.flip(rest.put({ route: reactionRoute("extra:999") }));

      yield* rest.put({ route: reactionRoute("emoji1:1") });

      expect(overflow).toMatchObject({ status: 400, code: 30_010 });
      expect(yield* emulator.reactions(channels.launch.id, anchor.id)).toHaveLength(
        MAX_DISTINCT_REACTIONS,
      );
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("needs Add Reactions only for an emoji nobody used yet", () =>
    Effect.gen(function* () {
      const { emulator, rest, bot, people, channels, anchor, reactionRoute } = yield* anchored;

      const [roleId] = bot.roleIds;

      yield* emulator.setRolePermissions({
        roleId,
        permissions: CONNECT_BOT_PERMISSIONS,
      });
      yield* emulator.setOverwrites({
        channelId: channels.launch.id,
        overwrites: [
          { id: channels.launch.guildId, type: "role", deny: PermissionFlagsBits.AddReactions },
        ],
      });
      yield* emulator.react({
        as: people.linus.id,
        channelId: channels.launch.id,
        messageId: anchor.id,
        emoji: "👀",
      });

      const fresh = yield* Effect.flip(
        rest.put({ route: reactionRoute(encodeURIComponent("🎉")) }),
      );

      yield* rest.put({ route: reactionRoute(encodeURIComponent("👀")) });

      expect(fresh).toMatchObject({ status: 403, code: 50_013 });
      expect(yield* emulator.reactions(channels.launch.id, anchor.id)).toStrictEqual([
        { emoji: { id: Option.none(), name: "👀" }, userIds: [people.linus.id, BOT_ID] },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("pins and unpins through the messages/pins routes", () =>
    Effect.gen(function* () {
      const { emulator, rest, bot, channels, anchor } = yield* anchored;

      const [roleId] = bot.roleIds;
      const route = Routes.channelMessagesPin(channels.launch.id, anchor.id);

      yield* rest.put({ route });
      yield* rest.put({ route });

      const pinned = yield* emulator.pins(channels.launch.id);
      const notices = Array.filter(
        yield* emulator.messages(channels.launch.id),
        ({ type }) => type === MessageType.ChannelPinnedMessage,
      );
      const legacy = yield* Effect.flip(
        rest.put({ route: Routes.channelPin(channels.launch.id, anchor.id) }),
      );

      yield* rest.delete({ route });

      const unpinned = yield* emulator.pins(channels.launch.id);

      yield* emulator.setRolePermissions({ roleId, permissions: PermissionFlagsBits.ViewChannel });

      const refused = yield* Effect.flip(rest.put({ route }));

      expect(pinned).toStrictEqual([anchor.id]);
      expect(notices).toMatchObject([
        { authorId: BOT_ID, referencedMessageId: Option.some(anchor.id) },
      ]);
      expect(legacy).toMatchObject({ status: 404, code: 0 });
      expect(unpinned).toStrictEqual([]);
      expect(refused).toMatchObject({ status: 403, code: 50_013 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );
});
