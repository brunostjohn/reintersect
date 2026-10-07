import type { DiscordEmulatorApp } from "#testFixtures/discordEmulator/types";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { permissionsOf } from "#testFixtures/discordEmulator/bits";
import { backendUrl } from "#utils/appUrl";

export const DISCORD_EMULATOR_CONNECT_APP = {
  name: "Reintersect Connect",
  clientId: "900000000000000001",
  clientSecret: "emulated-discord-connect-client-secret",
  botToken: "emulated-discord-connect-bot-token",
  botUsername: "Reintersect",
} satisfies DiscordEmulatorApp;

export const DISCORD_EMULATOR_IMPORT_APP = {
  name: "Reintersect Import",
  clientId: "900000000000000002",
  clientSecret: "emulated-discord-import-client-secret",
  botToken: "emulated-discord-import-bot-token",
  botUsername: "Reintersect Import",
} satisfies DiscordEmulatorApp;

export const DISCORD_EMULATOR_APPS: ReadonlyArray<DiscordEmulatorApp> = [
  DISCORD_EMULATOR_CONNECT_APP,
  DISCORD_EMULATOR_IMPORT_APP,
];

export const DISCORD_EMULATOR_CONNECT_REDIRECT_URI = new URL(
  "/connect/discord/oauth/callback",
  backendUrl,
).toString();

export const DISCORD_EMULATOR_IMPORT_REDIRECT_URI =
  "https://api.reintersect.test/chat-import/discord/install/callback";

export const DISCORD_EMULATOR_EVERYONE_PERMISSIONS = permissionsOf([
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.UseExternalEmojis,
]);
