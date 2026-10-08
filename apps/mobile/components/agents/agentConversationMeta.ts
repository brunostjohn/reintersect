import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { AGENT_INITIATION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";

const VERSION_TOKEN = /^[\d.]+$/;
const LEFT_TO_RIGHT_MARK = "\u200E";
const CLAUDE_LABEL_PREFIX = "Claude ";

const capitalizeToken = (token: string) =>
  VERSION_TOKEN.test(token) ? token : `${token.charAt(0).toUpperCase()}${token.slice(1)}`;

const formatTokens = (tokens: readonly string[]) =>
  tokens.reduce((text, token, index) => {
    if (index === 0) return capitalizeToken(token);
    const joinsVersion = VERSION_TOKEN.test(token) && VERSION_TOKEN.test(tokens[index - 1] ?? "");
    return `${text}${joinsVersion ? "." : " "}${capitalizeToken(token)}`;
  }, "");

export const formatAgentModelName = (modelId: string | null | undefined) => {
  if (!modelId) return undefined;
  const tokens = modelId.split("-");
  if (tokens[0] === "claude" && tokens.length > 1) return formatTokens(tokens.slice(1));
  if (tokens[0] === "gpt" && tokens.length > 1) return `GPT-${formatTokens(tokens.slice(1))}`;
  return formatTokens(tokens);
};

export const conversationDisplayTitle = (title: string) => `${LEFT_TO_RIGHT_MARK}${title}`;

export const modelMenuLabel = (model: Pick<ModelDetails, "displayName" | "provider">) =>
  model.provider === "AnthropicClaudeCode" && model.displayName.startsWith(CLAUDE_LABEL_PREFIX)
    ? model.displayName.slice(CLAUDE_LABEL_PREFIX.length)
    : model.displayName;

export const reasoningEffortLabel = (effort: ReasoningEffort) =>
  m[`agents_reasoning_effort_${effort}`]();

export interface ReadStateFacts {
  readStates?: { lastReadAt?: number | null; markedUnreadAt?: number | null } | null;
  lastRespondedAt?: number | null;
}

export const conversationHasUnread = (conversation: ReadStateFacts, generating: boolean) => {
  if (generating) return false;
  const markedUnreadAt = conversation.readStates?.markedUnreadAt ?? null;
  const lastReadAt = conversation.readStates?.lastReadAt ?? 0;
  return markedUnreadAt !== null || (conversation.lastRespondedAt ?? 0) > lastReadAt;
};

export type UnreadDotKind = "started" | "response" | "teammate";

interface UnreadDotFacts extends ReadStateFacts {
  lastRespondedById?: string | null;
  systemEvents?: { kind: string } | null;
}

interface UnreadDotOptions {
  conversation: UnreadDotFacts;
  generating: boolean;
  myMemberId: string | undefined;
}

export const conversationUnreadDot = ({
  conversation,
  generating,
  myMemberId,
}: UnreadDotOptions): UnreadDotKind | undefined => {
  if (!conversationHasUnread(conversation, generating)) return undefined;
  if (conversation.systemEvents?.kind === AGENT_INITIATION_SYSTEM_EVENT_KIND) return "started";
  if ((conversation.readStates?.markedUnreadAt ?? null) !== null) return "response";
  const responder = conversation.lastRespondedById ?? null;
  return responder !== null && responder !== myMemberId ? "teammate" : "response";
};

export const UNREAD_DOT_LABELS: Record<UnreadDotKind, () => string> = {
  started: m.agents_unread_self_started,
  response: m.agents_unread_response,
  teammate: m.agents_unread_from_teammate,
};

interface SubtitleFacts {
  hasError: boolean;
  modelId: string | null;
  messageCount: number;
}

export const conversationSubtitle = (conversation: SubtitleFacts, generating: boolean) => {
  if (generating) return m.agents_native_response_in_progress();
  if (conversation.hasError) return m.agents_status_last_reply_failed();
  const parts = [
    formatAgentModelName(conversation.modelId),
    conversation.messageCount > 0
      ? m.common_counts_messages({ count: conversation.messageCount })
      : undefined,
  ].filter((part): part is string => part !== undefined);
  return parts.length > 0 ? parts.join(" · ") : undefined;
};
