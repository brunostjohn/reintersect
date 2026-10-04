import type { ChatImportExportPartRow } from "$lib/components/chatImport/types";
import type {
  DiscordActionName,
  DiscordConnectFailure,
  DiscordExportFailure,
  DiscordRecovery,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { importFailureLine } from "$lib/components/chatImport/failureCopy";

type FailureCode = NonNullable<ChatImportExportPartRow["failureCode"]>;

type ToastedDiscordAction = Exclude<
  DiscordActionName,
  "completeDiscordInstall" | "announceDiscord"
>;

export const DISCORD_ACTION_FAILURE_LINES: Record<ToastedDiscordAction, string> = {
  beginDiscord: m.chat_import_discord_connect_action_failure_open(),
  reconnectDiscord: m.chat_import_discord_connect_action_failure_open(),
  confirmDiscordPeople: m.chat_import_discord_connect_action_failure_confirm_people(),
  skipDiscordAnnouncement: m.chat_import_discord_connect_action_failure_skip_announcement(),
  updateDiscordJoinLink: m.chat_import_discord_connect_action_failure_join_link(),
  allowDiscordPeople: m.chat_import_discord_connect_action_failure_allow_people(),
  startOverDiscord: m.chat_import_action_failure_restart(),
  restartDiscord: m.chat_import_action_failure_restart(),
};

const CONNECT_FAILURE_LINES: Record<Exclude<DiscordConnectFailure, "botRemoved">, string> = {
  denied: m.chat_import_discord_connect_failure_denied(),
  expired: m.chat_import_discord_connect_failure_expired(),
  missingPermissions: m.chat_import_discord_connect_failure_missing_permissions(),
  snapshot: m.chat_import_discord_connect_failure_snapshot(),
  failed: m.chat_import_discord_connect_failure_failed(),
};

interface ConnectFailureLineOptions {
  readonly failure: DiscordConnectFailure;
  readonly serverName: string | null;
}

export const discordConnectFailureLine = ({ failure, serverName }: ConnectFailureLineOptions) => {
  if (failure !== "botRemoved") return CONNECT_FAILURE_LINES[failure];

  return serverName
    ? m.chat_import_discord_connect_failure_bot_removed({ server: serverName })
    : m.chat_import_discord_connect_failure_bot_removed_fallback();
};

export const DISCORD_EXPORT_FAILURE_LINES: Record<DiscordExportFailure, string> = {
  markdownRendered: m.chat_import_discord_connect_export_failure_markdown_rendered(),
  invalid: m.chat_import_discord_connect_export_failure_invalid(),
  failed: m.chat_import_discord_connect_export_failure_failed(),
};

const DISCORD_PART_FAILURE_LINES: Partial<Record<FailureCode, string>> = {
  exportMarkdownRendered: DISCORD_EXPORT_FAILURE_LINES.markdownRendered,
  exportInvalid: DISCORD_EXPORT_FAILURE_LINES.invalid,
  exportWorkspaceMismatch: m.chat_import_discord_connect_export_failure_server_mismatch(),
  exportTooLarge: m.chat_import_discord_connect_export_failure_too_large(),
};

export const discordPartFailureLine = (code: FailureCode | null) =>
  (code ? DISCORD_PART_FAILURE_LINES[code] : undefined) ??
  importFailureLine({ stage: "export", code, provider: "discord" });

interface RecoveryLabelOptions {
  readonly failure: DiscordConnectFailure;
  readonly recovery: DiscordRecovery;
}

export const discordRecoveryLabel = ({ failure, recovery }: RecoveryLabelOptions) => {
  if (recovery.kind === "reconnect") return m.chat_import_discord_connect_reconnect_cta();

  return recovery.kind === "begin" && failure === "missingPermissions"
    ? m.chat_import_discord_connect_cta()
    : m.common_actions_try_again();
};

export const discordConnectedLine = (serverName: string | null) =>
  serverName
    ? m.chat_import_discord_connect_connected_server({ server: serverName })
    : m.chat_import_discord_connect_connected_fallback();
