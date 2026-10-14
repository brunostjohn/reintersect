import type {
  AnswerableInput,
  ChatMessage,
  People,
  ReopensInput,
  SameTopicInput,
} from "@reintersect/chat-structuring/contract";
import { cardText, displayName, modelText } from "@reintersect/chat-structuring/contract";
import { Array, Schema } from "effect";
import { instructedPromptParts, joinPromptParts } from "#circleChat/prompts/cache";

export const STRUCTURING_REOPENS_PROMPT_VERSION = "2026-10-10.1";

export const STRUCTURING_SAME_TOPIC_PROMPT_VERSION = "2026-10-10.1";

export const STRUCTURING_ANSWERABLE_PROMPT_VERSION = "2026-10-10.1";

export const ReopensAnswerSchema = Schema.Struct({
  relation: Schema.Literal("reopens", "contradicts", "consistent", "unrelated").annotations({
    description: "How the message relates to the Decision",
  }),
  decisionId: Schema.String.annotations({ description: "The id of the Decision it relates to" }),
  evidence: Schema.String.annotations({ description: "The words in the message that show it" }),
});

export const SameTopicAnswerSchema = Schema.Struct({
  relation: Schema.Literal("same", "related", "different").annotations({
    description: "Whether the two conversations are about the same thing",
  }),
  confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
});

export const AnswerableAnswerSchema = Schema.Struct({
  answerable: Schema.Boolean.annotations({
    description: "Whether the knowledge answers the question directly",
  }),
  answer: Schema.String.annotations({
    description: "The answer in one or two plain sentences, or empty",
  }),
  citations: Schema.Array(
    Schema.String.annotations({ description: "A knowledge id from the list" }),
  ).annotations({ description: "The knowledge ids the answer uses" }),
});

const messageLine = (people: People, message: ChatMessage) =>
  `[${message.id}] ${displayName(people, message.authorId)}: ${modelText(message)}`;

export const reopensPromptParts = (input: ReopensInput, people: People) =>
  instructedPromptParts({
    instructions: [
      "You check whether a new chat message reopens a Decision the team already made.",
      "relation is reopens when the message asks to revisit, undo or change what was decided; contradicts when it says or does the opposite of the Decision; consistent when it follows or builds on it; unrelated otherwise.",
      "decisionId is the id of the Decision it relates to. evidence quotes the words in the message that show it.",
      "When unsure, answer consistent or unrelated.",
    ],
    body: [
      "Decisions:",
      ...Array.map(
        input.decisions,
        ({ id, title, statement, decidedAt }) =>
          `[${id}] ${title} (decided ${decidedAt.slice(0, 10)}): ${statement}`,
      ),
      "",
      "Message:",
      messageLine(people, input.message),
    ],
  });

export const reopensPrompt = (input: ReopensInput, people: People) =>
  joinPromptParts(reopensPromptParts(input, people));

export interface SameTopicPromptOptions {
  readonly input: SameTopicInput;
  readonly people: People;
  readonly at: string;
}

export const sameTopicPromptParts = ({ input, people, at }: SameTopicPromptOptions) =>
  instructedPromptParts({
    instructions: [
      "You compare two conversations from different circles in the same workspace.",
      "relation is same when both are working on the same piece of work or the same question right now; related when they touch the same area but different work; different otherwise.",
      "confidence is between 0 and 1. When unsure, answer related or different.",
    ],
    body: [
      cardText({ card: input.a, label: "A", at, people }),
      "",
      cardText({ card: input.b, label: "B", at, people }),
    ],
  });

export const sameTopicPrompt = (options: SameTopicPromptOptions) =>
  joinPromptParts(sameTopicPromptParts(options));

export const answerablePromptParts = (input: AnswerableInput, people: People) =>
  instructedPromptParts({
    instructions: [
      "Someone asked a question in a team chat and nobody has answered it yet.",
      "Using only the knowledge below, decide whether you can answer it.",
      "answerable is true only when the knowledge answers the question directly and is still current.",
      "answer is one or two plain sentences with no dashes; leave it empty when answerable is false. citations lists the knowledge ids you used.",
      "When unsure, answerable is false.",
    ],
    body: [
      "Knowledge:",
      ...Array.map(input.knowledge, ({ id, kind, text }) => `[${id}] (${kind}) ${text}`),
      "",
      "Question:",
      messageLine(people, input.question),
    ],
  });

export const answerablePrompt = (input: AnswerableInput, people: People) =>
  joinPromptParts(answerablePromptParts(input, people));
