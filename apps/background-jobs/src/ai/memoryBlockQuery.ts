import type {
  AssistantContent,
  ModelMessage,
  ToolContent,
  UserContent,
  UserModelMessage,
} from "ai";
import { SYSTEM_MESSAGE_TAG, stripSystemMetadata } from "@reintersect/effect/utils";
import { Array, Option, pipe } from "effect";
import { MEMORY_QUERY_CHAR_CAP, MEMORY_REPOSITORY_LABEL_LIMIT } from "#ai/prompts/index";

const MINIMUM_QUERY_CHARS = 3;
const BLOCK_SEPARATOR = "\n\n";

const SYSTEM_MESSAGE_SPAN = new RegExp(
  `<${SYSTEM_MESSAGE_TAG}[^>]*>[\\s\\S]*?</${SYSTEM_MESSAGE_TAG}>`,
  "g",
);

type MessagePart =
  | Exclude<UserContent, string>[number]
  | Exclude<AssistantContent, string>[number]
  | ToolContent[number];

const partText = (part: MessagePart) => (part.type === "text" ? part.text : "");

const messageText = (message: ModelMessage) => {
  if (typeof message.content === "string") return message.content;

  const parts: readonly MessagePart[] = message.content;

  return pipe(
    parts,
    Array.map(partText),
    Array.filter((text) => text.length > 0),
    Array.join("\n"),
  );
};

export interface MemoryRetrievalQueryOptions {
  readonly repositoryLabels: ReadonlyArray<string>;
}

export const memoryRetrievalQuery = (
  messages: ReadonlyArray<ModelMessage>,
  { repositoryLabels }: MemoryRetrievalQueryOptions,
) => {
  const lastUserRun = pipe(
    Array.reverse(messages),
    Array.dropWhile((message) => message.role !== "user"),
    Array.takeWhile((message) => message.role === "user"),
    Array.reverse,
  );
  const text = pipe(lastUserRun, Array.map(messageText), Array.join("\n"));
  const spoken = stripSystemMetadata(`${text}${BLOCK_SEPARATOR}`)
    .replaceAll(SYSTEM_MESSAGE_SPAN, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

  if (spoken.length < MINIMUM_QUERY_CHARS) return Option.none<string>();

  const labels = Array.take(repositoryLabels, MEMORY_REPOSITORY_LABEL_LIMIT);
  const suffix = labels.length === 0 ? "" : `\n\nRepositories: ${Array.join(labels, ", ")}`;

  return Option.some(
    `${spoken.slice(0, MEMORY_QUERY_CHAR_CAP - suffix.length)}${suffix}`.slice(
      0,
      MEMORY_QUERY_CHAR_CAP,
    ),
  );
};

const prependToUserMessage = (message: UserModelMessage, block: string): UserModelMessage => {
  if (typeof message.content === "string") {
    return { ...message, content: `${block}${BLOCK_SEPARATOR}${message.content}` };
  }

  const parts = message.content;
  const firstText = Array.findFirstIndex(parts, (part) => part.type === "text");

  return Option.match(firstText, {
    onNone: (): UserModelMessage => ({
      ...message,
      content: [{ type: "text", text: block }, ...parts],
    }),
    onSome: (index): UserModelMessage => ({
      ...message,
      content: Array.modify(parts, index, (part) =>
        part.type === "text" ? { ...part, text: `${block}${BLOCK_SEPARATOR}${part.text}` } : part,
      ),
    }),
  });
};

export const withMemoryBlock = (messages: ReadonlyArray<ModelMessage>, block: string) =>
  Option.match(
    Array.findLastIndex(messages, (message) => message.role === "user"),
    {
      onNone: () => messages,
      onSome: (index) =>
        Array.modify(messages, index, (message) =>
          message.role === "user" ? prependToUserMessage(message, block) : message,
        ),
    },
  );
