import type { ActionHint, ActionHints, AppEvent, AppMessageActionContext, AppScope } from "./types";
import { m } from "@reintersect/copy/messages";

export const SCOPE_LABELS = {
  "conversations:read": m.apps_install_scope_conversations_read,
  "replies:write": m.apps_install_scope_replies_write,
  "decisions:read": m.apps_install_scope_decisions_read,
  "decisions:write": m.apps_install_scope_decisions_write,
  "calls:read": m.apps_install_scope_calls_read,
  "notifications:write": m.apps_install_scope_notifications_write,
  "memories:write": m.apps_install_scope_memories_write,
  "search:write": m.apps_install_scope_search_write,
  "blocks:write": m.apps_install_scope_blocks_write,
  "references:write": m.apps_install_scope_references_write,
} satisfies Record<AppScope, () => string>;

export const EVENT_LABELS = {
  "app.installed": m.apps_install_event_app_installed,
  "app.uninstalled": m.apps_install_event_app_uninstalled,
  "app.reconsentRequired": m.apps_install_event_app_reconsent_required,
  "block.created": m.apps_install_event_block_created,
  "block.removed": m.apps_install_event_block_removed,
  "reference.created": m.apps_install_event_reference_created,
  "reference.removed": m.apps_install_event_reference_removed,
  "decision.published": m.apps_install_event_decision_published,
  "decision.updated": m.apps_install_event_decision_updated,
  "call.recapReady": m.apps_install_event_call_recap_ready,
  "post.created": m.apps_install_event_post_created,
  "reply.created": m.apps_install_event_reply_created,
  "app.mentioned": m.apps_install_event_app_mentioned,
  "message.filed": m.apps_install_event_message_filed,
  "conversation.updated": m.apps_install_event_conversation_updated,
  "conversation.agreed": m.apps_install_event_conversation_agreed,
} satisfies Record<AppEvent, () => string>;

export const ACTION_HINT_LABELS = {
  readOnly: m.apps_install_access_hint_read_only,
  writes: m.apps_install_access_hint_writes,
  destructive: m.apps_install_access_hint_destructive,
} satisfies Record<ActionHint, () => string>;

export const MESSAGE_ACTION_READS = {
  message: m.apps_install_access_message_action_reads_message,
  thread: m.apps_install_access_message_action_reads_thread,
  conversation: m.apps_install_access_message_action_reads_conversation,
} satisfies Record<AppMessageActionContext, () => string>;

export const actionHintOf = ({ readOnly, destructive }: ActionHints): ActionHint => {
  if (destructive) return "destructive";
  if (readOnly) return "readOnly";

  return "writes";
};
