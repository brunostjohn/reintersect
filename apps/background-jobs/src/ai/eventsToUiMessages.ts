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
import { AGENT_ATTACHMENTS_MOUNT_PATH } from "#services/codingWorkspaceAttachments";

const BLOCK_SEPARATOR = "\n\n";
const UNNAMED_SENDER = "Teammate";
const ATTACHMENT_KEY_PREFIX_SEGMENTS = 2;

export interface AgentConversationUserMessageRow {
  id: string;
  content: JSONContent;
  author: { user: { firstName: string | null; lastName: string | null } };
  attachments?: ReadonlyArray<{
    readonly position: number;
    readonly fileUpload: { readonly objectUrl: string };
  }>;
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
  readonly codingEnabled?: boolean;
}

export interface UserMessageMarkdownOptions {
  readonly row: AgentConversationUserMessageRow;
  readonly attributeSenders: boolean;
  readonly codingEnabled?: boolean;
}

type Entry =
  | { readonly role: "user"; readonly id: string; readonly text: string }
  | { readonly role: "assistant"; readonly message: AgentUIMessage };

export const systemEventToMarkdown = ({
  kind,
  body,
}: Pick<AgentConversationSystemEventRow, "kind" | "body">) =>
  `<${SYSTEM_MESSAGE_TAG} kind="${kind}">\n${body}\n</${SYSTEM_MESSAGE_TAG}>`;

const senderBlock = ({ author }: AgentConversationUserMessageRow) => {
  const sender = promptContextValue(profileName(author.user)) || UNNAMED_SENDER;

  return `${SYSTEM_METADATA_OPEN_TAG}\nsender: ${sender}\n${SYSTEM_METADATA_CLOSE_TAG}`;
};

const attachmentMountPath = (objectUrl: string) => {
  const segments = objectUrl.split("/");
  if (segments.length <= ATTACHMENT_KEY_PREFIX_SEGMENTS) return undefined;

  return `${AGENT_ATTACHMENTS_MOUNT_PATH}/${segments.slice(ATTACHMENT_KEY_PREFIX_SEGMENTS).join("/")}`;
};

const mountedAttachmentBlock = (row: AgentConversationUserMessageRow) => {
  const paths = [...(row.attachments ?? [])]
    .sort((left, right) => left.position - right.position)
    .flatMap(({ fileUpload }) => {
      const path = attachmentMountPath(fileUpload.objectUrl);

      return path === undefined ? [] : [path];
    });
  if (paths.length === 0) return "";

  return [
    SYSTEM_METADATA_OPEN_TAG,
    "Attachments were included with this message. They are available inside a coding sandbox at:",
    ...paths,
    SYSTEM_METADATA_CLOSE_TAG,
  ].join("\n");
};

export const userMessageToMarkdown = ({
  row,
  attributeSenders,
  codingEnabled = false,
}: UserMessageMarkdownOptions) => {
  const body = agentDocToMarkdown(row.content);
  const attachments = codingEnabled ? mountedAttachmentBlock(row) : "";

  if (body.length === 0 && attachments.length === 0) return "";

  return [...(attributeSenders ? [senderBlock(row)] : []), attachments, body]
    .filter(Boolean)
    .join(BLOCK_SEPARATOR);
};

const toEntry = (
  event: AgentConversationEventRow,
  { attributeSenders, codingEnabled }: EventsToUiMessagesOptions,
): Entry | null => {
  if (event.userMessage !== null) {
    return {
      role: "user",
      id: event.userMessage.id,
      text: userMessageToMarkdown({ row: event.userMessage, attributeSenders, codingEnabled }),
    };
  }

  if (event.systemEvent !== null) {
    if (event.systemEvent.body.length === 0) return null;

    return {
      role: "user",
      id: event.systemEvent.id,
      text: systemEventToMarkdown(event.systemEvent),
    };
  }

  if (event.assistantMessage !== null) {
    const message = event.assistantMessage.message as AgentUIMessage;

    return message.parts.length === 0 ? null : { role: "assistant", message };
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
  options: EventsToUiMessagesOptions,
): AgentUIMessage[] =>
  events
    .flatMap((event) => {
      const entry = toEntry(event, options);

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
