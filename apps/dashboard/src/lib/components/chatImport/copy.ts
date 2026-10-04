import type { ChatImportActionName } from "./types";
import { m } from "@reintersect/copy/messages";
import { CONNECT_FAILURE_LINES } from "$lib/components/chatImport/connect/connectCopy";

export const LOAD_FAILED_LINE = m.chat_import_load_failed();

export const ACTION_FAILURE_LINES: Record<ChatImportActionName, string> = {
  begin: m.chat_import_action_failure_begin(),
  completeOAuth: CONNECT_FAILURE_LINES.failed,
  confirmCircles: m.chat_import_action_failure_confirm_circles(),
  invitePeople: m.chat_import_action_failure_invite_people(),
  announce: m.chat_import_action_failure_announce(),
  confirmOptions: m.chat_import_action_failure_confirm_options(),
  retryProposal: m.chat_import_action_failure_retry_proposal(),
  restart: m.chat_import_action_failure_restart(),
  retry: m.chat_import_action_failure_restart(),
  cancel: m.chat_import_action_failure_cancel(),
  dismiss: m.chat_import_action_failure_dismiss(),
  startOver: m.chat_import_action_failure_restart(),
  setKeepExport: m.chat_import_action_failure_set_keep_export(),
};
