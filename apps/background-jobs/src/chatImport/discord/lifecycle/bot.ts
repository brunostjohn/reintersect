import type { ChatImportRow } from "#chatImport/types";

export const DISCORD_BOT_HOLDING_STATUSES: ReadonlyArray<ChatImportRow["status"]> = [
  "active",
  "failed",
];

export const isDiscordBotImport = ({
  provider,
  source,
}: Pick<ChatImportRow, "provider" | "source">) => provider === "discord" && source === "oauth";
