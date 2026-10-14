import type { ChatMessage, ConversationCard, People } from "@reintersect/chat-structuring/contract";
import {
  cardText,
  displayName,
  modelText,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Schema } from "effect";
import { instructedPromptParts, joinPromptParts } from "#circleChat/prompts/cache";

export const STRUCTURING_CONSOLIDATE_PROMPT_VERSION = "2026-10-10.1";

export const CONSOLIDATE_PROMPT_NAME = "circle_chat_consolidate";

const Alias = (description: string) => Schema.String.annotations({ description });

const Reason = Schema.String.annotations({ description: "Why, in one short plain sentence" });

export const ConsolidateAnswerSchema = Schema.Struct({
  merges: Schema.Array(
    Schema.Struct({
      conversations: Schema.Array(Alias("A conversation alias such as C2")).annotations({
        description: "Two or more conversations that are really one topic",
      }),
      into: Alias("The alias of the conversation to keep"),
      reason: Reason,
    }),
  ).annotations({ description: "Conversations to merge" }),
  splits: Schema.Array(
    Schema.Struct({
      conversation: Alias("The conversation that drifted"),
      fromMessage: Alias("The message alias, such as M7, where the new topic starts"),
      titleHint: Schema.String.annotations({ description: "A short title for the new topic" }),
      reason: Reason,
    }),
  ).annotations({ description: "Conversations to split" }),
  renames: Schema.Array(
    Schema.Struct({
      conversation: Alias("The conversation to rename"),
      title: Schema.String.annotations({
        description: `The better title, at most ${TITLE_MAX_LENGTH} characters, sentence case`,
      }),
      reason: Reason,
    }),
  ).annotations({ description: "Conversations whose title no longer fits" }),
});

export type ConsolidateAnswer = typeof ConsolidateAnswerSchema.Type;

export interface ConsolidatePromptOptions {
  readonly day: string;
  readonly cards: ReadonlyArray<readonly [string, ConversationCard]>;
  readonly messages: ReadonlyArray<readonly [string, ChatMessage, string]>;
  readonly people: People;
  readonly at: string;
}

export const consolidatePromptParts = ({
  day,
  cards,
  messages,
  people,
  at,
}: ConsolidatePromptOptions) =>
  instructedPromptParts({
    instructions: [
      `You review one day (${day}) of a team chat that was already sorted into conversations, and suggest fixes to that structure.`,
      "Suggest a merge when two or more conversations are really the same topic, and name the one to keep in into.",
      "Suggest a split when a conversation drifted into a separate topic from one message on; name that message and give a short title hint.",
      `Suggest a rename when a title no longer says what the conversation is about. Titles are at most ${TITLE_MAX_LENGTH} characters, sentence case, with no trailing period, no quotes and no dashes.`,
      "Give a short reason for each suggestion. Suggest nothing when the structure is right; every suggestion is reviewed by a person.",
    ],
    body: [
      "Conversations:",
      ...Array.map(cards, ([alias, card]) => cardText({ card, label: alias, at, people })),
      "",
      "Messages (alias, conversation, author, text):",
      ...Array.map(
        messages,
        ([alias, message, conversation]) =>
          `[${alias}] ${conversation} ${displayName(people, message.authorId)}: ${modelText(message)}`,
      ),
    ],
  });

export const consolidatePrompt = (options: ConsolidatePromptOptions) =>
  joinPromptParts(consolidatePromptParts(options));
