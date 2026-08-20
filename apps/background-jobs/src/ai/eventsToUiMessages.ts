import type { JSONContent } from "@tiptap/core";
import type { AgentUIMessage } from "#exports/ai/index";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";

const BLOCK_SEPARATOR = "\n\n";

export interface AgentConversationEventRow {
  id: string;
  sortPath: string;
  userMessage: { id: string; content: JSONContent } | null;
  assistantMessage: { id: string; message: unknown } | null;
  systemEvent: { id: string; kind: string; data: { summary: string } } | null;
}

type Entry =
  | { readonly role: "user"; readonly id: string; readonly text: string }
  | { readonly role: "assistant"; readonly message: AgentUIMessage };

const systemEventToMarkdown = ({ kind, data }: { kind: string; data: { summary: string } }) =>
  `<system-message kind="${kind}">\n${data.summary}\n</system-message>`;

const toEntry = (event: AgentConversationEventRow): Entry | null => {
  if (event.userMessage !== null) {
    return {
      role: "user",
      id: event.userMessage.id,
      text: agentDocToMarkdown(event.userMessage.content),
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
): AgentUIMessage[] =>
  events
    .flatMap((event) => {
      const entry = toEntry(event);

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
