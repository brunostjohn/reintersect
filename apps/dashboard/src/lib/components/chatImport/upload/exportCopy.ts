import type { SlackExportUploadFailureReason } from "$lib/analytics/types";
import type { ChatImportExportPartRow, ChatImportProvider } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { discordPartFailureLine } from "$lib/components/chatImport/discord/discordCopy";
import { importFailureLine } from "$lib/components/chatImport/failureCopy";

export const KEEP_EXPORT_LABEL = m.chat_import_keep_export_label();

export const KEEP_EXPORT_DETAIL = m.chat_import_keep_export_detail();

export interface DropZoneCopy {
  readonly dropTitle: string;
  readonly pickTitle: string;
  readonly hint: string;
}

export const DROP_ZONE_COPY: Record<ChatImportProvider, DropZoneCopy> = {
  slack: {
    dropTitle: m.chat_import_upload_drop_title(),
    pickTitle: m.chat_import_upload_pick_title(),
    hint: m.chat_import_upload_drop_hint(),
  },
  discord: {
    dropTitle: m.chat_import_discord_connect_upload_drop_title(),
    pickTitle: m.chat_import_discord_connect_upload_pick_title(),
    hint: m.chat_import_discord_connect_upload_drop_hint(),
  },
};

const SHARED_REJECTION_LINES = {
  empty: m.chat_import_upload_rejected_empty(),
  reserve: m.chat_import_upload_rejected_reserve(),
  upload: m.chat_import_upload_rejected_upload(),
  complete: m.chat_import_upload_rejected_complete(),
} as const;

export const REJECTION_LINES: Record<
  ChatImportProvider,
  Record<SlackExportUploadFailureReason, string>
> = {
  slack: {
    ...SHARED_REJECTION_LINES,
    not_zip: m.chat_import_upload_rejected_not_zip(),
    too_large: m.chat_import_upload_rejected_too_large(),
  },
  discord: {
    ...SHARED_REJECTION_LINES,
    not_zip: m.chat_import_discord_connect_upload_rejected_type(),
    too_large: m.chat_import_discord_connect_upload_rejected_too_large(),
  },
};

export const partFailureLine = (provider: ChatImportProvider, part: ChatImportExportPartRow) =>
  provider === "discord"
    ? discordPartFailureLine(part.failureCode)
    : importFailureLine({ stage: "export", code: part.failureCode, provider });
