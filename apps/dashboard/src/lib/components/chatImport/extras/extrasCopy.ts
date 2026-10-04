import type { ChatImportProvider } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";

export const customEmojiDetail = (count: number) =>
  count > 0
    ? m.chat_import_custom_emoji_detail_count({ count })
    : m.chat_import_custom_emoji_detail();

export const INTEGRATIONS_NOTE = m.chat_import_integrations_note();

export const INTEGRATION_SETUP_CTA = m.chat_import_integration_setup_cta();

export const FINISH_SETUP_CTA = m.chat_import_finish_setup_cta();

export const INTEGRATIONS_HEADINGS: Record<ChatImportProvider, string> = {
  slack: m.chat_import_integrations_heading(),
  discord: m.chat_import_integrations_heading_discord(),
};

export const KEEPS_BACK_HEADINGS: Record<ChatImportProvider, string> = {
  slack: m.chat_import_keeps_back_heading(),
  discord: m.chat_import_keeps_back_heading_discord(),
};

interface KeepsBackOptions {
  readonly huddleTranscriptCount: number;
  readonly groupDmCount: number;
}

const huddlesLine = (count: number) =>
  count > 0 ? m.chat_import_huddle_transcripts({ count }) : m.chat_import_keeps_back_huddles();

export const keepsBackLines = ({ huddleTranscriptCount, groupDmCount }: KeepsBackOptions) => [
  m.chat_import_keeps_back_private(),
  huddlesLine(huddleTranscriptCount),
  m.chat_import_keeps_back_workflows(),
  ...(groupDmCount > 0 ? [m.chat_import_group_dms({ count: groupDmCount })] : []),
];

export const DISCORD_KEEPS_BACK_LINES = [
  m.chat_import_keeps_back_calls_discord(),
  m.chat_import_keeps_back_dms_discord(),
  m.chat_import_keeps_back_roles_discord(),
  m.chat_import_keeps_back_stickers_discord(),
  m.chat_import_keeps_back_polls_discord(),
];

export const WINDOW_DETAILS: Record<ChatImportProvider, string> = {
  slack: m.chat_import_extras_window_detail(),
  discord: m.chat_import_extras_window_detail_discord(),
};
