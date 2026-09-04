import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { ConversationEventRow, ConversationMessageMeta } from "./eventsToChatMessages";
import { settleStreamingParts } from "@reintersect/background-jobs/ai";
import { createUlid } from "@reintersect/database/ulid";
import { toMessageAuthor } from "./eventsToChatMessages";

export interface AgentEventRow extends ConversationEventRow {
  localMessage?: AgentUIMessage;
}

export interface AgentStartRow {
  id: string;
  sortPath: string;
}

export interface AgentRow {
  messageId: string;
  message: AgentUIMessage;
  source: "chat" | "zero";
  meta?: ConversationMessageMeta;
}

export const agentEventKey = (event: AgentEventRow) =>
  event.localMessage?.id ?? event.userMessage?.id ?? event.assistantMessage?.id ?? event.id;

export const chatOverridesByMessageId = (
  events: readonly AgentEventRow[],
): ReadonlyMap<string, AgentUIMessage> =>
  new Map(
    events.flatMap((event) =>
      event.localMessage ? [[event.localMessage.id, event.localMessage] as const] : [],
    ),
  );

export const agentEventStartRow = (event: AgentEventRow): AgentStartRow => ({
  id: event.id,
  sortPath: event.sortPath,
});

export const toAgentRow = (
  event: AgentEventRow,
  overrides?: ReadonlyMap<string, AgentUIMessage>,
): AgentRow | null => {
  if (event.localMessage) {
    return { messageId: event.localMessage.id, message: event.localMessage, source: "chat" };
  }

  if (event.userMessage) {
    const override = overrides?.get(event.userMessage.id);

    return {
      messageId: event.userMessage.id,
      message: override ?? {
        id: event.userMessage.id,
        role: "user",
        parts: [{ type: "data-userContent", data: event.userMessage.content as JSONContent }],
      },
      source: override === undefined ? "zero" : "chat",
      meta: {
        createdAt: event.userMessage.createdAt,
        eventId: event.id,
        sortPath: event.sortPath,
        author: toMessageAuthor(event.userMessage),
        reactions: event.userMessage.reactions,
        attachments: event.userMessage.attachments,
      },
    };
  }

  if (event.assistantMessage) {
    const override = overrides?.get(event.assistantMessage.id);

    return {
      messageId: event.assistantMessage.id,
      message: override ?? settleStreamingParts(event.assistantMessage.message as AgentUIMessage),
      source: override === undefined ? "zero" : "chat",
      meta: {
        createdAt: event.assistantMessage.createdAt,
        eventId: event.id,
        feedback: event.assistantMessage.feedback?.[0],
        sortPath: event.sortPath,
        reactions: event.assistantMessage.reactions,
        attachments: event.assistantMessage.attachments,
      },
    };
  }

  return null;
};

export const toAgentRows = (events: readonly AgentEventRow[]): AgentRow[] =>
  events.flatMap((event) => {
    const row = toAgentRow(event);

    return row === null ? [] : [row];
  });

export class AgentTailEvents {
  readonly #sortPathByMessageId = new Map<string, string>();

  event(message: AgentUIMessage): AgentEventRow {
    const existing = this.#sortPathByMessageId.get(message.id);
    const sortPath = existing ?? createUlid(Date.now());
    if (existing === undefined) this.#sortPathByMessageId.set(message.id, sortPath);

    return { id: sortPath, sortPath, localMessage: message };
  }
}
