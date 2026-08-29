import type { JSONContent } from "@tiptap/core";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  profileName,
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { promptContextValue } from "#ai/prompts/index";

const BLOCK_SEPARATOR = "\n\n";
const UNNAMED_SENDER = "Teammate";

export interface AgentConversationUserMessageRow {
  id: string;
  content: JSONContent;
  author: { user: { firstName: string | null; lastName: string | null } };
}

export interface AgentConversationSystemEventRow {
  id: string;
  kind: string;
  body: string;
}

export interface AgentConversationEventRow {
  id: string;
  sortPath: string;
  userMessage: AgentConversationUserMessageRow | null;
  assistantMessage: { id: string; message: unknown } | null;
  systemEvent: AgentConversationSystemEventRow | null;
}

export interface EventsToUiMessagesOptions {
  readonly attributeSenders: boolean;
}

type Entry =
  | { readonly role: "user"; readonly id: string; readonly text: string }
  | { readonly role: "assistant"; readonly message: AgentUIMessage };

const systemEventToMarkdown = ({ kind, body }: AgentConversationSystemEventRow) =>
  `<${SYSTEM_MESSAGE_TAG} kind="${kind}">\n${body}\n</${SYSTEM_MESSAGE_TAG}>`;

const senderBlock = ({ author }: AgentConversationUserMessageRow) => {
  const sender = promptContextValue(profileName(author.user)) || UNNAMED_SENDER;

  return `${SYSTEM_METADATA_OPEN_TAG}\nsender: ${sender}\n${SYSTEM_METADATA_CLOSE_TAG}`;
};

const userMessageToMarkdown = (row: AgentConversationUserMessageRow, attributeSenders: boolean) => {
  const body = agentDocToMarkdown(row.content);

  if (body.length === 0 || !attributeSenders) return body;

  return `${senderBlock(row)}${BLOCK_SEPARATOR}${body}`;
};

const toEntry = (event: AgentConversationEventRow, attributeSenders: boolean): Entry | null => {
  if (event.userMessage !== null) {
    return {
      role: "user",
      id: event.userMessage.id,
      text: userMessageToMarkdown(event.userMessage, attributeSenders),
    };
  }

  if (event.systemEvent !== null) {
    return {
      role: "user",
      id: event.systemEvent.id,
      text: systemEventToMarkdown(event.systemEvent),
    };
  }

  if (event.assistantMessage !== null) {
    return { role: "assistant", message: event.assistantMessage.message as AgentUIMessage };
  }

  return null;
};

const userMessage = (id: string, text: string) =>
  ({ id, role: "user", parts: [{ type: "text", text }] }) satisfies AgentUIMessage;

const mergedText = (message: AgentUIMessage, addition: string) => {
  const [part] = message.parts;
  const existing = part?.type === "text" ? part.text : "";

  return `${existing}${BLOCK_SEPARATOR}${addition}`;
};

export const eventsToUiMessages = (
  events: readonly AgentConversationEventRow[],
  { attributeSenders }: EventsToUiMessagesOptions,
): AgentUIMessage[] =>
  events
    .flatMap((event) => {
      const entry = toEntry(event, attributeSenders);

      return entry === null || (entry.role === "user" && entry.text.length === 0) ? [] : [entry];
    })
    .reduce<AgentUIMessage[]>((messages, entry) => {
      if (entry.role === "assistant") return [...messages, entry.message];

      const previous = messages[messages.length - 1];

      if (previous?.role === "user") {
        return [
          ...messages.slice(0, -1),
          userMessage(previous.id, mergedText(previous, entry.text)),
        ];
      }

      return [...messages, userMessage(entry.id, entry.text)];
    }, []);
