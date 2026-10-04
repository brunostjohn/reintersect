export const DISCORD_CHAT_EXPORTER_URL = "https://github.com/Tyrrrz/DiscordChatExporter";

export const DISCORD_EXPORT_COMMAND =
  // i18n-ignore: a DiscordChatExporter CLI invocation, copied verbatim into a terminal
  "DiscordChatExporter.Cli exportguild --token <token> --guild <server id> --format Json --markdown false --include-threads all --media --utc --output <folder>";

export const DISCORD_EXPORT_COMMAND_TOKENS = Array.from(
  DISCORD_EXPORT_COMMAND.matchAll(/<[^>]+>|\S+/g),
  ([token]) => token,
);

export const DISCORD_EXPORT_PROSE_FLAGS = /(--markdown false|--format Json)/;
