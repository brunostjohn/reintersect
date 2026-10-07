import { m } from "@reintersect/copy/messages";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect } from "effect";

const { ApplicationCommandOptionType, ApplicationIntegrationType, InteractionContextType } =
  DiscordApi;

const subcommand = (
  name: string,
  description: string,
): DiscordApi.APIApplicationCommandSubcommandOption => ({
  type: ApplicationCommandOptionType.Subcommand,
  name,
  description,
});

await Effect.gen(function* () {
  const discord = yield* DiscordConnect;

  const registered = yield* discord.bulkOverwriteGlobalCommands([
    {
      name: "reintersect",
      description: m.connect_discord_command_description(),
      contexts: [InteractionContextType.Guild],
      integration_types: [ApplicationIntegrationType.GuildInstall],
      options: [
        subcommand("help", m.connect_discord_command_help_description()),
        subcommand("status", m.connect_discord_command_status_description()),
        subcommand("link", m.connect_discord_command_link_description()),
        subcommand("disconnect", m.connect_discord_command_disconnect_description()),
        subcommand("forget-me", m.connect_discord_command_forget_me_description()),
      ],
    },
  ]);

  yield* Effect.logInfo("Registered the Discord Connect commands", {
    commands: Array.map(registered, ({ id, name }) => ({ id, name })),
  });
}).pipe(Effect.provide(DiscordConnect.Default), Effect.runPromise);
