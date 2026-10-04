import type { ChatImportProvider, ChatImportRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { CONNECT_FAILURE_LINES } from "$lib/components/chatImport/connect/connectCopy";

type ChatImportStage = NonNullable<ChatImportRow["failedStage"]>;

type ChatImportFailureCode = NonNullable<ChatImportRow["failureCode"]>;

export const RETRY_IMPORT_CTA = m.common_actions_try_again();

export const ADD_BOT_AGAIN_CTA = m.chat_import_failed_add_bot_cta();

export const UPLOAD_NEW_EXPORT_CTA = m.chat_import_failed_upload_export_cta();

export const CONNECT_SLACK_AGAIN_CTA = m.chat_import_failed_connect_slack_cta();

export const RETRY_RECONNECT_LINES: Record<ChatImportProvider, string> = {
  slack: m.chat_import_retry_reconnect(),
  discord: m.chat_import_retry_reconnect_discord(),
};

export const START_OVER_CTA = m.chat_import_start_over_cta();

export const RECONNECT_SCOPE_LINE = m.chat_import_reconnect_line();

export const RECONNECT_SCOPE_HINT = m.chat_import_reconnect_hint();

export const RECONNECT_SCOPE_CTA = m.chat_import_reconnect_cta();

export const OPEN_SETTINGS_CTA = m.chat_import_open_settings_cta();

export const CIRCLES_CREATE_FAILED_HINT = m.chat_import_circles_create_failed_hint();

const SHARED_STAGE_FAILURE_LINES = {
  proposal: m.chat_import_failure_stage_proposal(),
  circles: m.chat_import_failure_stage_circles(),
  export: m.chat_import_failure_stage_export(),
  messages: m.chat_import_failure_stage_messages(),
  extras: m.chat_import_failure_stage_extras(),
  files: m.chat_import_failure_stage_files(),
  finalize: m.chat_import_failure_stage_finalize(),
} as const;

const STAGE_FAILURE_LINES: Record<ChatImportProvider, Record<ChatImportStage, string>> = {
  slack: {
    oauth: m.chat_import_failure_stage_oauth(),
    snapshot: m.chat_import_failure_stage_snapshot(),
    ...SHARED_STAGE_FAILURE_LINES,
  },
  discord: {
    oauth: m.chat_import_failure_stage_oauth_discord(),
    snapshot: m.chat_import_failure_stage_snapshot_discord(),
    ...SHARED_STAGE_FAILURE_LINES,
  },
};

type FailureCodeLines = Partial<Record<ChatImportFailureCode, string>>;

const FAILURE_CODE_LINES: Record<ChatImportProvider, FailureCodeLines> = {
  slack: {
    exportInvalid: m.chat_import_failure_export_invalid(),
    exportWorkspaceMismatch: m.chat_import_failure_export_workspace_mismatch(),
    exportTooLarge: m.chat_import_failure_export_too_large(),
    storageUnavailable: m.chat_import_failure_storage_unavailable(),
    authRevoked: m.chat_import_failure_slack_auth_revoked(),
    scopeMissing: RECONNECT_SCOPE_LINE,
    enterpriseUnsupported: CONNECT_FAILURE_LINES.enterpriseUnsupported,
  },
  discord: {
    exportInvalid: m.chat_import_failure_export_invalid_discord(),
    exportWorkspaceMismatch: m.chat_import_failure_export_workspace_mismatch_discord(),
    exportTooLarge: m.chat_import_failure_export_too_large_discord(),
    exportMarkdownRendered: m.chat_import_failure_export_markdown_rendered(),
    storageUnavailable: m.chat_import_failure_storage_unavailable(),
    authRevoked: m.chat_import_failure_auth_revoked_discord(),
    missingPermissions: m.chat_import_failure_missing_permissions(),
    botRemoved: m.chat_import_failure_bot_removed(),
  },
};

export type ImportFailureRecovery = "retry" | "reconnectSlack" | "addBot" | "uploadExport";

const RECOVERIES: Record<
  ChatImportProvider,
  Partial<Record<ChatImportFailureCode, ImportFailureRecovery>>
> = {
  slack: {
    authRevoked: "reconnectSlack",
    scopeMissing: "reconnectSlack",
  },
  discord: {
    authRevoked: "addBot",
    missingPermissions: "addBot",
    botRemoved: "addBot",
    exportInvalid: "uploadExport",
    exportMarkdownRendered: "uploadExport",
  },
};

interface FailureRecoveryOptions {
  readonly code: ChatImportFailureCode | null;
  readonly provider: ChatImportProvider;
}

export const importFailureRecovery = ({ code, provider }: FailureRecoveryOptions) =>
  (code ? RECOVERIES[provider][code] : undefined) ?? "retry";

interface FailureLineOptions {
  readonly stage: ChatImportStage | null;
  readonly code: ChatImportFailureCode | null;
  readonly provider: ChatImportProvider;
}

export const importFailureLine = ({ stage, code, provider }: FailureLineOptions) =>
  (code ? FAILURE_CODE_LINES[provider][code] : undefined) ??
  (stage ? STAGE_FAILURE_LINES[provider][stage] : m.chat_import_failure_generic());

interface FailureDetailOptions {
  readonly stage: ChatImportStage | null;
  readonly messages: number;
}

export const importFailureDetail = ({ stage, messages }: FailureDetailOptions) => {
  if (stage === "circles") return CIRCLES_CREATE_FAILED_HINT;

  return messages > 0
    ? m.chat_import_failed_kept_messages({ count: messages })
    : m.chat_import_failed_nothing_lost();
};
