import type { SlackConnectFailure } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";

export type ReadScopeKey = "channels" | "people" | "emoji" | "bookmarks" | "messages";

export interface ReadScopeItem {
  readonly key: ReadScopeKey;
  readonly label: string;
  readonly detail: string;
}

export const CONNECT_TITLE = m.chat_import_connect_title();

export const CONNECT_DESCRIPTION = m.chat_import_connect_description();

export const CONNECT_CTA = m.chat_import_connect_cta();

export const CONNECT_RETRY_CTA = m.common_actions_try_again();

export const CONNECT_CONTINUE_CTA = m.common_actions_continue();

export const CONNECT_EXPORT_QUESTION = m.chat_import_connect_export_question();

export const CONNECT_EXPORT_LINK = m.chat_import_connect_export_link();

export const CONNECT_OAUTH_LINK = m.chat_import_connect_oauth_link();

export const CONNECT_EXPORT_HINT = m.chat_import_connect_export_hint();

export const CONNECT_REDIRECTING = m.chat_import_connect_redirecting();

export const READ_SCOPE_HEADING = m.chat_import_read_scope_heading();

export const READ_SCOPE_ITEMS: readonly ReadScopeItem[] = [
  {
    key: "channels",
    label: m.chat_import_read_scope_channels_label(),
    detail: m.chat_import_read_scope_channels_detail(),
  },
  {
    key: "people",
    label: m.common_labels_people(),
    detail: m.chat_import_read_scope_people_detail(),
  },
  {
    key: "emoji",
    label: m.chat_import_custom_emoji_label(),
    detail: m.chat_import_read_scope_emoji_detail(),
  },
  {
    key: "bookmarks",
    label: m.chat_import_read_scope_bookmarks_label(),
    detail: m.chat_import_read_scope_bookmarks_detail(),
  },
  {
    key: "messages",
    label: m.chat_import_read_scope_messages_label(),
    detail: m.chat_import_read_scope_messages_detail(),
  },
];

export const connectedLine = (teamName: string | null) =>
  teamName ? m.chat_import_connected_team({ teamName }) : m.chat_import_connected_slack();

export const CONNECT_FAILURE_LINES: Record<SlackConnectFailure, string> = {
  failed: m.chat_import_connect_failure_failed(),
  denied: m.chat_import_connect_failure_denied(),
  expired: m.chat_import_connect_failure_expired(),
  enterpriseUnsupported: m.chat_import_connect_failure_enterprise_unsupported(),
  scopeMissing: m.chat_import_connect_failure_scope_missing(),
  mismatch: m.chat_import_connect_failure_mismatch(),
};
