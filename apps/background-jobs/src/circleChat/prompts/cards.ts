import type {
  ChatMessage,
  ConversationCard,
  ConversationEvent,
  People,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import {
  cardText,
  displayName,
  LINE_MAX_LENGTH,
  modelText,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Match, Schema } from "effect";
import { instructedPromptParts, joinPromptParts } from "./cache.ts";
import { minuteStamp } from "./render.ts";

export const STRUCTURING_TITLE_PROMPT_VERSION = "2026-10-10.1";

export const STRUCTURING_LINE_PROMPT_VERSION = "2026-10-12.1";

export const STRUCTURING_STATUS_PROMPT_VERSION = "2026-10-12.2";

export const STRUCTURING_SETTLED_PROMPT_VERSION = "2026-10-10.1";

export const TitleAnswerSchema = Schema.Struct({
  title: Schema.String.annotations({
    description: `The title, at most ${TITLE_MAX_LENGTH} characters, in sentence case`,
  }),
});

export const LineAnswerSchema = Schema.Struct({
  line: Schema.String.annotations({
    description: `Where the conversation stands now, at most ${LINE_MAX_LENGTH} characters`,
  }),
});

export const SettledAnswerSchema = Schema.Struct({
  agreed: Schema.Boolean.annotations({ description: "Whether the proposal was agreed" }),
  statement: Schema.String.annotations({ description: "What was agreed, in one plain sentence" }),
  evidenceMessageIds: Schema.Array(
    Schema.String.annotations({ description: "A message id from the transcript" }),
  ).annotations({ description: "The proposal and the messages that accept it" }),
  confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
});

export interface CardPromptInput {
  readonly card: ConversationCard;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
  readonly at: string;
  readonly statuses?: StatusSet;
  readonly events?: ReadonlyArray<ConversationEvent>;
}

export const cardTranscript = ({
  messages,
  people,
}: Pick<CardPromptInput, "messages" | "people">) =>
  Array.join(
    Array.map(messages, (message) => {
      const reply = message.replyToId === undefined ? "" : ` (reply to ${message.replyToId})`;

      return `[${message.id}] ${displayName(people, message.authorId)} (${message.authorId})${reply}: ${modelText(message)}`;
    }),
    "\n",
  );

const eventText = (event: ConversationEvent) =>
  Match.value(event).pipe(
    Match.discriminatorsExhaustive("kind")({
      agentRun: ({ state, title }) => `agent run ${state}: ${title}`,
      call: ({ state }) => `call ${state}`,
      pullRequest: ({ state, reference }) => `pull request ${state}: ${reference}`,
      linear: ({ state, reference }) => `Linear issue ${state}: ${reference}`,
      decision: ({ title }) => `Decision published: ${title}`,
    }),
  );

const eventLines = (events: ReadonlyArray<ConversationEvent>) =>
  Array.isNonEmptyReadonlyArray(events)
    ? [
        "",
        "Events:",
        ...Array.map(events, (event) => `- ${minuteStamp(event.at)} ${eventText(event)}`),
      ]
    : [];

const cardBlock = (input: CardPromptInput, statuses: StatusSet | undefined) =>
  cardText({ card: input.card, label: "C1", at: input.at, people: input.people, statuses });

const withContext = (instructions: ReadonlyArray<string>, input: CardPromptInput) =>
  instructedPromptParts({
    instructions,
    body: [
      "Conversation card:",
      cardBlock(input, input.statuses),
      ...eventLines(input.events ?? []),
      "",
      "Messages:",
      cardTranscript(input),
    ],
  });

export const statusPromptParts = (input: CardPromptInput, statusSet: StatusSet) =>
  withContext(
    [
      "You read one conversation from a team chat and say where it stands.",
      `statusId is one of these ids: ${Array.join(
        Array.map(statusSet.statuses, ({ id, phase }) => `${id} (${phase})`),
        ", ",
      )}. Only choose a discussing, waiting or agreed status; runs, pull requests and Decisions set the others.`,
      "Choose waiting when a question or request is addressed to a person who has not answered, reacted or handed it on yet. List those people's ids in waitingOn; otherwise waitingOn is empty.",
      "A message that only mentions people, sent by the asker within two minutes of their own question, addresses that question to the people it mentions.",
      "Choose waiting with an empty waitingOn and waitingOnRoom true when someone asks the whole room (anyone, someone, does anyone know, any ideas) and nobody else has replied to it, answered it or reacted to it yet. A person who is named or pinged comes first: list them in waitingOn and leave waitingOnRoom false. Otherwise waitingOnRoom is false.",
      "A question that puts a choice to the group (do we, can we, should we) is discussing, not a question to the room. A reply that answers someone, even with a question back to them, doesn't make the conversation wait on them.",
      "Choose agreed when a proposal has a clear yes from someone other than the person who proposed it and nothing since reopens it.",
      "evidenceMessageIds lists the message ids that show the status: for waiting, the messages that ask each person, or the question to the room. confidence is between 0 and 1.",
    ],
    { ...input, statuses: statusSet },
  );

export const statusPrompt = (input: CardPromptInput, statusSet: StatusSet) =>
  joinPromptParts(statusPromptParts(input, statusSet));

export const settledPromptParts = (input: CardPromptInput) =>
  withContext(
    [
      "You decide whether a conversation in a team chat reached agreement on a proposal.",
      "agreed is true only when someone other than the person who proposed it clearly accepts the proposal and nobody pushes back afterwards. The proposer agreeing with themselves never counts.",
      "statement says what was agreed in one plain sentence. evidenceMessageIds lists the proposal and the messages that accept it. confidence is between 0 and 1.",
    ],
    input,
  );

export const settledPrompt = (input: CardPromptInput) => joinPromptParts(settledPromptParts(input));

export const titlePromptParts = (input: CardPromptInput) =>
  withContext(
    [
      `Write a title for this conversation: at most ${TITLE_MAX_LENGTH} characters, sentence case, specific to what it is about, no trailing period, no quotes, no dashes.`,
    ],
    input,
  );

export const titlePrompt = (input: CardPromptInput) => joinPromptParts(titlePromptParts(input));

export const linePromptParts = (input: CardPromptInput) =>
  withContext(
    [
      `Write one line that says where this conversation stands now: at most ${LINE_MAX_LENGTH} characters, present tense, no trailing period, no dashes.`,
      "Lead with the state itself: what was settled, what is done, or what is still open. Name a person only when they own the next step or someone is waiting on them, and never list who took part.",
      "The title already says what the conversation is about, and the line sits right under it. Say what the title doesn't: where it stands, who or what it waits on, or what happens next. Never repeat or paraphrase the title, and don't open with its words.",
    ],
    input,
  );

export const linePrompt = (input: CardPromptInput) => joinPromptParts(linePromptParts(input));

export interface CardRepairPromptOptions {
  readonly prompt: string;
  readonly previous: unknown;
  readonly problems: ReadonlyArray<string>;
}

export type CardRepairSuffixOptions = Omit<CardRepairPromptOptions, "prompt">;

export const cardRepairSuffix = ({ previous, problems }: CardRepairSuffixOptions) =>
  `\n${Array.join(
    [
      "",
      "Your previous answer had problems:",
      ...Array.map(problems, (problem) => `- ${problem}`),
      `Previous answer: ${JSON.stringify(previous)}`,
      "Answer again and fix every problem.",
    ],
    "\n",
  )}`;

export const cardRepairPrompt = ({ prompt, ...repair }: CardRepairPromptOptions) =>
  `${prompt}${cardRepairSuffix(repair)}`;
