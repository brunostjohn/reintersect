import type { StoryUnitKind } from "./types.ts";
import { createHash } from "node:crypto";
import { Array, Option, pipe } from "effect";

export const STORY_UNIT_VERSIONS = {
  conversation: 3,
  call: 2,
  dmWindow: 2,
  agentChat: 2,
  codingSession: 3,
} as const satisfies Record<StoryUnitKind, number>;

export const STORY_UNIT_TEXT_MAX_CHARS = 1200;

export const STORY_UNIT_LINE_MAX_CHARS = 240;

export const STORY_UNIT_EXCERPT_MAX_CHARS = 400;

export const CONVERSATION_TEXT_MESSAGES = 6;

export const CODING_SESSION_TEXT_PROMPTS = 3;

export interface ConversationUnitTextInput {
  readonly title: string;
  readonly whereStands: Option.Option<string>;
  readonly agreedStatement: Option.Option<string>;
  readonly decisionTitle: Option.Option<string>;
  readonly messages: ReadonlyArray<string>;
}

export interface CallUnitTopic {
  readonly title: string;
  readonly items: ReadonlyArray<string>;
}

export interface CallUnitTextInput {
  readonly title: Option.Option<string>;
  readonly headline: Option.Option<string>;
  readonly topics: ReadonlyArray<CallUnitTopic>;
}

export interface DmWindowUnitTextInput {
  readonly pairLines: ReadonlyArray<string>;
  readonly messages: ReadonlyArray<string>;
}

export interface AgentChatUnitTextInput {
  readonly title: Option.Option<string>;
  readonly summary: Option.Option<string>;
  readonly firstUserMessage: Option.Option<string>;
  readonly finalAnswer: Option.Option<string>;
}

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

const clipText = (text: string, maxChars: number) =>
  pipe(Array.fromIterable(text), Array.take(maxChars), Array.join(""));

const excerpt = (maxChars: number) => (text: string) => clipText(collapse(text), maxChars).trim();

const lines = (texts: ReadonlyArray<string>) =>
  pipe(
    texts,
    Array.map(collapse),
    Array.filter((text) => text !== ""),
  );

const messageLines = (messages: ReadonlyArray<string>) =>
  Array.map(lines(messages), excerpt(STORY_UNIT_LINE_MAX_CHARS));

const optionalExcerpt = (text: Option.Option<string>) =>
  Option.toArray(Option.map(text, excerpt(STORY_UNIT_EXCERPT_MAX_CHARS)));

export const storyUnitText = (parts: ReadonlyArray<string>) =>
  clipText(Array.join(lines(parts), "\n"), STORY_UNIT_TEXT_MAX_CHARS);

export const storyUnitTextHash = (text: string) => createHash("sha256").update(text).digest("hex");

export const conversationUnitText = ({
  title,
  whereStands,
  agreedStatement,
  decisionTitle,
  messages,
}: ConversationUnitTextInput) =>
  storyUnitText([
    title,
    ...Option.toArray(whereStands),
    ...Option.toArray(agreedStatement),
    ...Option.toArray(decisionTitle),
    ...Array.take(messageLines(messages), CONVERSATION_TEXT_MESSAGES),
  ]);

export const callUnitText = ({ title, headline, topics }: CallUnitTextInput) =>
  storyUnitText([
    ...Option.toArray(title),
    ...Option.toArray(headline),
    ...Array.map(topics, (topic) => topic.title),
    ...Array.flatMap(topics, (topic) => messageLines(topic.items)),
  ]);

export const dmWindowUnitText = ({ pairLines, messages }: DmWindowUnitTextInput) =>
  storyUnitText([...pairLines, ...messageLines(messages)]);

export const agentChatUnitText = ({
  title,
  summary,
  firstUserMessage,
  finalAnswer,
}: AgentChatUnitTextInput) =>
  storyUnitText([
    ...Option.toArray(title),
    ...optionalExcerpt(summary),
    ...optionalExcerpt(firstUserMessage),
    ...optionalExcerpt(finalAnswer),
  ]);

export const codingSessionUnitText = (prompts: ReadonlyArray<string>) =>
  storyUnitText(messageLines(prompts));
