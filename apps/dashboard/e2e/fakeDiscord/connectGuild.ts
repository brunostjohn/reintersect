import type { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import type { FakeDiscordConnectGuild, FakeDiscordConnectPerson } from "./types";
import { DiscordApi } from "@reintersect/effect/services";
import { DISCORD_EMULATOR_CONNECT_APP } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Option } from "effect";

const { PermissionFlagsBits } = DiscordApi;

const GUILD_ICON = "c0ffee00c0ffee00c0ffee00c0ffee01";

interface EmulatedPerson {
  readonly id: string;
  readonly username: string;
}

interface EmulatedTag {
  readonly id: string;
  readonly name: string;
}

const person = ({ id, username }: EmulatedPerson, name: string): FakeDiscordConnectPerson => ({
  id,
  username,
  name,
});

const tagNamed = (tags: ReadonlyArray<EmulatedTag>, name: string) =>
  Array.findFirst(tags, (tag) => tag.name === name).pipe(
    Option.map(({ id }) => id),
    Option.getOrElse(() => ""),
  );

export const seedConnectGuild = Effect.fn("fakeDiscord.seedConnectGuild")(function* (
  emulator: DiscordEmulator,
  name: string,
) {
  const ada = yield* emulator.seedUser({ username: "ada", globalName: "Ada Lovelace" });
  const guild = yield* emulator.seedGuild({ name, ownerId: ada.id, icon: GUILD_ICON });
  const member = (username: string, globalName: string) =>
    emulator.seedMember({ guildId: guild.id, username, globalName });

  const grace = yield* member("grace", "Grace Hopper");
  const linus = yield* member("linus", "Linus Pauling");
  const margaret = yield* member("margaret", "Margaret Hamilton");

  const everyone = { id: guild.id, type: "role" as const };
  const textCategory = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "Text Channels",
    kind: "category",
  });
  const general = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "general",
    parentId: textCategory.id,
    topic: "Say hello",
    overwrites: [{ id: linus.id, type: "member", deny: PermissionFlagsBits.ViewChannel }],
  });
  const announcements = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "announcements",
    kind: "announcement",
    parentId: textCategory.id,
  });
  const locked = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "locked",
    parentId: textCategory.id,
    overwrites: [{ ...everyone, deny: PermissionFlagsBits.ManageWebhooks }],
  });
  const staff = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "staff",
    parentId: textCategory.id,
    overwrites: [
      { ...everyone, deny: PermissionFlagsBits.ViewChannel },
      {
        id: DISCORD_EMULATOR_CONNECT_APP.clientId,
        type: "member",
        allow: PermissionFlagsBits.ViewChannel,
      },
    ],
  });
  const hidden = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "hidden",
    parentId: textCategory.id,
    overwrites: [{ ...everyone, deny: PermissionFlagsBits.ViewChannel }],
  });
  const communityCategory = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "Community",
    kind: "category",
  });
  const help = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "help",
    kind: "forum",
    parentId: communityCategory.id,
    topic: "Ask for help here",
    tags: [{ name: "Bug" }, { name: "Idea" }],
    requireTag: true,
  });

  return {
    id: guild.id,
    name: guild.name,
    people: {
      ada: person(ada, "Ada Lovelace"),
      grace: person(grace, "Grace Hopper"),
      linus: person(linus, "Linus Pauling"),
      margaret: person(margaret, "Margaret Hamilton"),
    },
    channels: {
      textCategory: textCategory.id,
      general: general.id,
      announcements: announcements.id,
      locked: locked.id,
      staff: staff.id,
      hidden: hidden.id,
      communityCategory: communityCategory.id,
      help: help.id,
    },
    tags: { bug: tagNamed(help.availableTags, "Bug"), idea: tagNamed(help.availableTags, "Idea") },
  } satisfies FakeDiscordConnectGuild;
});
