import { describe, expect, it } from "@effect/vitest";
import {
  ConnectDiscordHandoffInvalidError,
  ConnectDiscordInstallationRevokedError,
} from "@reintersect/effect/errors";
import { DiscordApi } from "@reintersect/effect/services";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Exit } from "effect";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { listDiscordInstallChannels } from "./channels";
import {
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  installDiscordFromInvite,
  seedDiscordGuild,
} from "./testFixtures";

const { ChannelFlags, PermissionFlagsBits } = DiscordApi;

const listedPrivacy = (nonce: string) =>
  Effect.map(listDiscordInstallChannels({ nonce }), ({ categories }) =>
    Object.fromEntries(
      Array.map(
        Array.flatMap(categories, ({ channels }) => channels),
        (channel) => [channel.name, channel.private] as const,
      ),
    ),
  );

const seedPrivateChannels = (guildId: string) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const locked = [
      { id: guildId, type: "role", deny: PermissionFlagsBits.ViewChannel },
      { id: DISCORD_BOT_USER_ID, type: "member", allow: PermissionFlagsBits.ViewChannel },
    ] as const;
    const vault = yield* emulator.seedChannel({
      guildId,
      name: "Vault",
      kind: "category",
      overwrites: locked,
    });

    yield* emulator.seedChannel({ guildId, name: "partner-ops", overwrites: locked });
    yield* emulator.seedChannel({
      guildId,
      name: "partner-ideas",
      kind: "forum",
      overwrites: locked,
    });
    yield* emulator.seedChannel({
      guildId,
      name: "vault-chat",
      parentId: vault.id,
      overwrites: locked,
    });
  });

const textChannel = (id: string, name: string) => ({
  id,
  name,
  kind: "text",
  private: false,
  missing: [],
  requireTag: false,
  tags: [],
  connectedElsewhere: false,
});

describe("listDiscordInstallChannels", () => {
  it.effect("groups the channels the bot can see by category and explains each one", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const hidden = { id: guild.id, type: "role", deny: PermissionFlagsBits.ViewChannel } as const;
      const vip = yield* emulator.seedChannel({
        guildId: guild.id,
        name: "vip",
        overwrites: [
          hidden,
          { id: DISCORD_BOT_USER_ID, type: "member", allow: PermissionFlagsBits.ViewChannel },
        ],
      });
      const quiet = yield* emulator.seedChannel({
        guildId: guild.id,
        name: "quiet",
        overwrites: [
          { id: DISCORD_BOT_USER_ID, type: "member", deny: PermissionFlagsBits.PinMessages },
        ],
      });

      yield* emulator.seedChannel({ guildId: guild.id, name: "secret", overwrites: [hidden] });
      yield* emulator.seedChannel({
        guildId: guild.id,
        name: "masked",
        flags: ChannelFlags.ChannelObfuscated,
      });
      yield* emulator.seedChannel({ guildId: guild.id, name: "lounge", kind: "voice" });

      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      const [idea, ideaStaff] = channels.ideas.availableTags;
      const [urgent, triageStaff] = channels.triage.availableTags;

      expect(yield* listDiscordInstallChannels({ nonce })).toStrictEqual({
        installation: { guildName: "Acme", guildIconUrl: null },
        categories: [
          {
            id: null,
            name: null,
            channels: [
              { ...textChannel(channels.news.id, "news"), kind: "announcement" },
              {
                ...textChannel(channels.triage.id, "triage"),
                kind: "forum",
                requireTag: true,
                tags: [urgent, triageStaff],
              },
              { ...textChannel(vip.id, "vip"), private: true },
              { ...textChannel(quiet.id, "quiet"), missing: ["PinMessages"] },
            ],
          },
          {
            id: channels.partners.id,
            name: "Partners",
            channels: [
              textChannel(channels.launch.id, "launch"),
              {
                ...textChannel(channels.ideas.id, "ideas"),
                kind: "forum",
                tags: [idea, ideaStaff],
              },
            ],
          },
        ],
      });
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("marks a channel private whenever @everyone can't see it", () =>
    Effect.gen(function* () {
      const { ada, guild } = yield* seedDiscordGuild;

      yield* seedPrivateChannels(guild.id);

      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      expect(yield* listedPrivacy(nonce)).toStrictEqual({
        news: false,
        triage: false,
        "partner-ops": true,
        "partner-ideas": true,
        launch: false,
        ideas: false,
        "vault-chat": true,
      });
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("marks every channel private when @everyone can't view the server by default", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild } = yield* seedDiscordGuild;

      yield* emulator.setRolePermissions({
        roleId: guild.id,
        permissions: PermissionFlagsBits.SendMessages,
      });
      yield* emulator.seedChannel({
        guildId: guild.id,
        name: "welcome",
        overwrites: [{ id: guild.id, type: "role", allow: PermissionFlagsBits.ViewChannel }],
      });

      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      expect(yield* listedPrivacy(nonce)).toStrictEqual({
        news: true,
        triage: true,
        welcome: false,
        launch: true,
        ideas: true,
      });
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("lists only the channels the installer can see, even when the bot sees more", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guild } = yield* seedDiscordGuild;
      const grace = yield* emulator.seedMember({ guildId: guild.id, username: "grace" });

      yield* seedPrivateChannels(guild.id);
      yield* emulator.seedChannel({
        guildId: guild.id,
        name: "grace-desk",
        overwrites: [
          { id: guild.id, type: "role", deny: PermissionFlagsBits.ViewChannel },
          { id: DISCORD_BOT_USER_ID, type: "member", allow: PermissionFlagsBits.ViewChannel },
          { id: grace.id, type: "member", allow: PermissionFlagsBits.ViewChannel },
        ],
      });

      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: grace.id,
        guildId: guild.id,
      });

      expect(yield* listedPrivacy(nonce)).toStrictEqual({
        news: false,
        triage: false,
        "grace-desk": true,
        launch: false,
        ideas: false,
      });
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("lists nothing for an installer who is no longer in the server", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guild } = yield* seedDiscordGuild;
      const outsider = yield* emulator.seedUser({ username: "linus" });
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: outsider.id,
        guildId: guild.id,
      });

      expect((yield* listDiscordInstallChannels({ nonce })).categories).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("reports a revoked installation once the bot has left the server", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild } = yield* seedDiscordGuild;
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* emulator.removeBot({ guildId: guild.id });

      expect(yield* Effect.exit(listDiscordInstallChannels({ nonce }))).toStrictEqual(
        Exit.fail(new ConnectDiscordInstallationRevokedError()),
      );
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("rejects an unknown install handoff", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(listDiscordInstallChannels({ nonce: "missing" }))).toStrictEqual(
        Exit.fail(new ConnectDiscordHandoffInvalidError()),
      );
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
