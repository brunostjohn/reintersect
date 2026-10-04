import type { ChatImportProvider } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";

interface HomeCardLabels {
  readonly menu: string;
  readonly dismiss: string;
  readonly hideWithSetup: string;
  readonly archives: string;
}

export const HOME_CARD_LABELS: Record<ChatImportProvider, HomeCardLabels> = {
  slack: {
    menu: m.chat_import_home_menu_label(),
    dismiss: m.chat_import_home_dismiss_label(),
    hideWithSetup: m.chat_import_home_hide_with_setup_label(),
    archives: m.chat_import_done_archives_label(),
  },
  discord: {
    menu: m.chat_import_home_menu_label_discord(),
    dismiss: m.chat_import_home_dismiss_label_discord(),
    hideWithSetup: m.chat_import_home_hide_with_setup_label_discord(),
    archives: m.chat_import_done_archives_label_discord(),
  },
};

export const HOME_CARD_TITLES = {
  awaitingExport: m.chat_import_home_title_awaiting_export(),
  uploading: m.chat_import_home_title_uploading(),
  inspecting: m.chat_import_home_title_inspecting(),
  importing: m.chat_import_home_title_importing(),
  files: m.chat_import_home_title_files(),
  remembering: m.chat_import_home_title_remembering(),
  done: m.chat_import_home_title_done(),
  doneWithoutHistory: m.chat_import_home_title_done_without_history(),
  failed: m.chat_import_home_title_failed(),
  readingHistory: m.chat_import_home_title_importing(),
} as const;

export const DISCORD_HOME_CARD_TITLES: Record<keyof typeof HOME_CARD_TITLES, string> = {
  awaitingExport: m.chat_import_home_title_awaiting_export_discord(),
  uploading: m.chat_import_home_title_uploading_discord(),
  inspecting: m.chat_import_home_title_inspecting(),
  importing: m.chat_import_home_title_importing(),
  files: m.chat_import_home_title_files(),
  remembering: m.chat_import_home_title_remembering(),
  done: m.chat_import_home_title_done_discord(),
  doneWithoutHistory: m.chat_import_home_title_done_without_history_discord(),
  failed: m.chat_import_home_title_failed(),
  readingHistory: m.chat_import_home_title_reading_discord(),
};

export const filesProgressLine = (downloaded: number, total: number) =>
  m.chat_import_files_progress({ downloaded, count: total });

export const filesEstimatedLine = (downloaded: number, total: number) =>
  m.chat_import_files_progress_estimated({ downloaded, count: total });

export const rememberingProgressLine = (done: number, planned: number) =>
  planned === 0
    ? m.chat_import_progress_starting()
    : m.chat_import_progress_remembering({ done, count: planned });
