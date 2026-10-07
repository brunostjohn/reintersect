import { PrismaService } from "@reintersect/database";
import { DiscordApi } from "@reintersect/effect/services";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
  DiscordEmulatorTestLayer,
} from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Layer, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { EncryptionTestLayer, makeSlackFake } from "#connect/slackTestFixtures";
import { chooseDiscordChannel } from "./install";
import { beginDiscordInstall, completeDiscordInstall } from "./oauth";

export const DISCORD_BOT_USER_ID = DISCORD_EMULATOR_CONNECT_APP.clientId;

export const DiscordConnectTestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

export const postedMessages = (channelId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) => emulator.messages(channelId)).pipe(
    Effect.map(Array.filter(({ type }) => type === DiscordApi.MessageType.Default)),
  );

export const seedDiscordGuild = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;

  const ada = yield* emulator.seedUser({ username: "ada", globalName: "Ada Lovelace" });
  const guild = yield* emulator.seedGuild({ name: "Acme", ownerId: ada.id });
  const partners = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "Partners",
    kind: "category",
  });
  const launch = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "launch",
    parentId: partners.id,
  });
  const news = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "news",
    kind: "announcement",
  });
  const ideas = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "ideas",
    kind: "forum",
    parentId: partners.id,
    tags: [{ name: "idea" }, { name: "staff", moderated: true }],
  });
  const triage = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "triage",
    kind: "forum",
    tags: [{ name: "urgent" }, { name: "staff", moderated: true }],
    requireTag: true,
  });

  return { ada, guild, channels: { partners, launch, news, ideas, triage } };
});

interface InstallDiscordOptions {
  readonly inviteToken: string;
  readonly installerId: string;
  readonly guildId: string;
}

export const installDiscordFromInvite = ({
  inviteToken,
  installerId,
  guildId,
}: InstallDiscordOptions) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const { authorizeUrl } = yield* beginDiscordInstall({ inviteToken });
    const { code, state } = yield* emulator.authorize({
      authorizeUrl,
      userId: installerId,
      guildId,
    });
    const { redirectUrl } = yield* completeDiscordInstall({
      state: Option.some(state),
      code: Option.some(code),
      error: Option.none(),
    });

    return { redirectUrl, nonce: new URL(redirectUrl).searchParams.get("install") ?? "" };
  });

interface ConnectDiscordChannelOptions extends InstallDiscordOptions {
  readonly connectionId: string;
  readonly channelId: string;
  readonly defaultTagId?: string;
}

export const connectDiscordChannel = ({
  connectionId,
  channelId,
  defaultTagId,
  ...install
}: ConnectDiscordChannelOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { nonce } = yield* installDiscordFromInvite(install);

    yield* chooseDiscordChannel({
      nonce,
      channelId,
      defaultTagId: Option.fromNullable(defaultTagId),
    });

    return yield* db.teamConnectionPeer.findFirstOrThrow({
      where: { connectionId, kind: "discord" },
      include: { chatInstallation: true, chatSecret: true },
    });
  });
