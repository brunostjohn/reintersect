import { PermissionFlagsBits } from "discord-api-types/v10";
import { Effect } from "effect";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";

export const seedDiscordEmulatorGuild = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;

  const ada = yield* emulator.seedUser({ username: "ada", globalName: "Ada Lovelace" });
  const guild = yield* emulator.seedGuild({ name: "Acme", ownerId: ada.id });
  const bot = yield* emulator.installBot({ guildId: guild.id });
  const grace = yield* emulator.seedMember({
    guildId: guild.id,
    username: "grace",
    globalName: "Grace Hopper",
  });
  const linus = yield* emulator.seedMember({ guildId: guild.id, username: "linus" });

  const launch = yield* emulator.seedChannel({ guildId: guild.id, name: "launch" });
  const news = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "news",
    kind: "announcement",
  });
  const ideas = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "ideas",
    kind: "forum",
    tags: [{ name: "idea" }, { name: "bug" }],
  });
  const triage = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "triage",
    kind: "forum",
    tags: [{ name: "urgent" }],
    requireTag: true,
  });
  const secret = yield* emulator.seedChannel({
    guildId: guild.id,
    name: "secret",
    overwrites: [{ id: guild.id, type: "role", deny: PermissionFlagsBits.ViewChannel }],
  });

  return {
    guild,
    bot,
    people: { ada, grace, linus },
    channels: { launch, news, ideas, triage, secret },
  };
});
