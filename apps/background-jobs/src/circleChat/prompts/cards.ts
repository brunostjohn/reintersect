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
  SETTLED_PROPOSAL_KINDS,
  SETTLED_PROPOSALS_MAX,
  StatusOutputSchema,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Match, Schema } from "effect";
import { instructedPromptParts, joinPromptParts } from "./cache.ts";
import { minuteStamp } from "./render.ts";

export const STRUCTURING_TITLE_PROMPT_VERSION = "2026-10-22.1";

export const STRUCTURING_LINE_PROMPT_VERSION = "2026-10-23.1";

export const STRUCTURING_STATUS_PROMPT_VERSION = "2026-10-24.2";

export const STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION = "2026-10-24.3";

export const STRUCTURING_SETTLED_PROMPT_VERSION = "2026-10-22.5";

export const TitleAnswerSchema = Schema.Struct({
  title: Schema.String.annotations({
    description: `The title, at most ${TITLE_MAX_LENGTH} characters, in sentence case`,
  }),
});

export const LineAnswerSchema = Schema.Struct({
  line: Schema.String.annotations({
    description: `Where the conversation stands now, at most ${LINE_MAX_LENGTH} characters`,
  }),
  show: Schema.Boolean.annotations({
    description:
      "Whether a reader learns something from the line that the title and the status don't already say",
  }),
});

const TranscriptIdSchema = Schema.String.annotations({
  description: "A message id from the transcript",
});

export const SettledAnswerSchema = Schema.Struct({
  proposals: Schema.Array(
    Schema.Struct({
      proposalId: Schema.String.annotations({
        description: "The id of the message that puts the proposal forward",
      }),
      kind: Schema.Literal(...SETTLED_PROPOSAL_KINDS).annotations({
        description: "What kind of proposal it is",
      }),
      commits: Schema.Boolean.annotations({
        description:
          "Whether the team commits to act on it, rather than agreeing in principle or brainstorming",
      }),
      acceptanceIds: Schema.Array(TranscriptIdSchema).annotations({
        description: "Later messages from people other than the proposer that accept it",
      }),
      objectionIds: Schema.Array(TranscriptIdSchema).annotations({
        description: "Later messages that push back on, doubt or reopen this proposal",
      }),
      statement: Schema.String.annotations({
        description: "The proposal as the decision the team made or would make, in one sentence",
      }),
    }).annotations({ description: "One proposal from the conversation" }),
  ).annotations({
    description: `The proposals in the conversation, oldest first, at most ${SETTLED_PROPOSALS_MAX}`,
  }),
});

export const StatusAnswerSchema = Schema.Struct({
  ...StatusOutputSchema.fields,
  relayed: Schema.Array(
    Schema.Struct({
      wait: Schema.String.annotations({ description: "The handle of an outside wait, such as x1" }),
      messageId: Schema.String.annotations({
        description: "The id of the message that says it was answered or done",
      }),
    }).annotations({ description: "An outside wait a message says was answered or done" }),
  ).annotations({
    description: "The outside waits a message says were answered or done, or an empty list",
  }),
});

export type StatusAnswer = typeof StatusAnswerSchema.Type;

export interface CardExternalWait {
  readonly handle: string;
  readonly name: string;
  readonly why: string;
}

export interface CardPromptInput {
  readonly card: ConversationCard;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
  readonly at: string;
  readonly statuses?: StatusSet;
  readonly events?: ReadonlyArray<ConversationEvent>;
  readonly externalWaits?: ReadonlyArray<CardExternalWait>;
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

const externalWaitLines = (waits: ReadonlyArray<CardExternalWait>) =>
  Array.isNonEmptyReadonlyArray(waits)
    ? [
        "",
        "Waiting on people outside the workspace:",
        ...Array.map(waits, ({ handle, name, why }) => `- ${handle} ${name}: ${why}`),
      ]
    : [];

const withContext = (instructions: ReadonlyArray<string>, input: CardPromptInput) =>
  instructedPromptParts({
    instructions,
    body: [
      "Conversation card:",
      cardBlock(input, input.statuses),
      ...eventLines(input.events ?? []),
      ...externalWaitLines(input.externalWaits ?? []),
      "",
      "Messages:",
      cardTranscript(input),
    ],
  });

const reactionsOf = (people: People, { reactions }: ChatMessage) =>
  Array.join(
    Array.map(
      reactions,
      ({ emoji, actorIds }) =>
        `${emoji} from ${Array.join(
          Array.map(actorIds, (id) => displayName(people, id)),
          ", ",
        )}`,
    ),
    "; ",
  );

const withReactionsShown = (input: CardPromptInput): CardPromptInput => ({
  ...input,
  messages: Array.map(input.messages, (message) =>
    Array.isNonEmptyReadonlyArray(message.reactions)
      ? { ...message, text: `${message.text} (reactions: ${reactionsOf(input.people, message)})` }
      : message,
  ),
});

const STATUS_DONE_RULES = [
  "Choose done only when the chat shows the conversation's work is finished in one of two ways:",
  "- the person who did the work says it's finished (fixed, shipped, merged, deployed, live, sorted), or Reintersect gave its own answer or run summary, and then someone else acknowledges that message (thanks, nice, got it, an emoji like 🙌) by replying to it, writing right after it or reacting to it;",
  "- someone asked the conversation's open question, someone else answered it, and then the person who asked closed it (thanks, got it, cool).",
  "A finished statement nobody else has acknowledged yet is not done. An answer the asker hasn't closed is not done. A question or proposal after the acknowledgement means it isn't done. In those cases choose where it stands instead.",
];

const STATUS_EVIDENCE =
  "evidenceMessageIds lists the message ids that show the status: for waiting, the messages that ask each person, or the question to the room; for done, the finished statement and the message acknowledging it, or the question, the answer and the asker's close; for doing, the message saying it. confidence is between 0 and 1.";

const REQUEST_CLOSE_DONE_RULES = [
  "Choose done only when the chat shows the conversation's work is finished in one of three ways:",
  "- the person who did the work says it's finished (fixed, shipped, merged, deployed, live, sorted), or Reintersect gave its own answer or run summary, and then someone else acknowledges that message (thanks, nice, got it, an emoji like 🙌) by replying to it, writing right after it or reacting to it;",
  "- someone asked the conversation's open question, someone else answered it, and then the person who asked closed it (thanks, got it, cool);",
  "- the conversation opened with someone asking a named person to do something for them, and that person's reply says they did it or that what was asked for is now in place, so nothing is left to do (they sent it, shared it, set it up, made the change). The asker doesn't need to thank them first.",
  "A finished statement nobody else has acknowledged yet is not done. An answer to a question the asker hasn't closed is not done. A reply to a request that only answers a question about it, agrees or says yes, asks something back, promises it or starts on it is not done. A question or proposal after the acknowledgement or the reply means it isn't done. In those cases choose where it stands instead.",
];

const REQUEST_CLOSE_EVIDENCE =
  "evidenceMessageIds lists the message ids that show the status: for waiting, the messages that ask each person, or the question to the room; for done, the finished statement and the message acknowledging it, the question, the answer and the asker's close, or the request and the reply saying it's done; for doing, the message saying it. confidence is between 0 and 1.";

const OUTSIDE_WAIT_RULE =
  "Waiting on people outside the workspace, when it is listed, holds what the team asked someone outside the workspace for and is still waiting on. Those people never go in waitingOn, and that wait is tracked on its own: when nobody in the workspace was asked anything, don't choose waiting for it. relayed lists each of those waits that a message says was answered or done, such as \"Sam sent the questionnaire over\" or \"Dana says the budget is 40k\", with the wait's handle in wait and that message's id in messageId. Saying it is coming, chasing it or asking about it again doesn't count. Otherwise relayed is empty.";

interface StatusRules {
  readonly done: ReadonlyArray<string>;
  readonly evidence: string;
}

interface StatusPartsOptions {
  readonly input: CardPromptInput;
  readonly statusSet: StatusSet;
  readonly rules: StatusRules;
}

const statusParts = ({ input, statusSet, rules }: StatusPartsOptions) =>
  withContext(
    [
      "You read one conversation from a team chat and say where it stands.",
      `statusId is one of these ids: ${Array.join(
        Array.map(statusSet.statuses, ({ id, phase }) => `${id} (${phase})`),
        ", ",
      )}. Never choose a decided or quiet status: a Decision sets decided and time sets quiet. Runs, pull requests and Linear issues also set doing and done.`,
      "Choose waiting when a question or request is addressed to a person who has not answered, reacted or handed it on yet. List those people's ids in waitingOn; otherwise waitingOn is empty.",
      "A message that only mentions people, sent by the asker within two minutes of their own question, addresses that question to the people it mentions.",
      "Choose waiting with an empty waitingOn and waitingOnRoom true when someone asks the whole room (anyone, someone, does anyone know, any ideas) and nobody else has replied to it, answered it or reacted to it yet. A person who is named or pinged comes first: list them in waitingOn and leave waitingOnRoom false. Otherwise waitingOnRoom is false.",
      "A question that puts a choice to the group (do we, can we, should we) is discussing, not a question to the room. A reply that answers someone, even with a question back to them, doesn't make the conversation wait on them.",
      "Choose agreed when a proposal has a clear yes from someone other than the person who proposed it and nothing since reopens it.",
      ...rules.done,
      "Choose doing when a person says they're working on it right now (working on it, fixing it, on it, PR up). A promise to do it later, or a plan, isn't doing.",
      rules.evidence,
      ...Array.match(input.externalWaits ?? [], {
        onEmpty: () => [],
        onNonEmpty: () => [OUTSIDE_WAIT_RULE],
      }),
    ],
    { ...withReactionsShown(input), statuses: statusSet },
  );

export const statusPromptParts = (input: CardPromptInput, statusSet: StatusSet) =>
  statusParts({
    input,
    statusSet,
    rules: { done: STATUS_DONE_RULES, evidence: STATUS_EVIDENCE },
  });

export const requestClosePromptParts = (input: CardPromptInput, statusSet: StatusSet) =>
  statusParts({
    input,
    statusSet,
    rules: { done: REQUEST_CLOSE_DONE_RULES, evidence: REQUEST_CLOSE_EVIDENCE },
  });

export const statusPrompt = (input: CardPromptInput, statusSet: StatusSet) =>
  joinPromptParts(statusPromptParts(input, statusSet));

export const settledPromptParts = (input: CardPromptInput) =>
  withContext(
    [
      "You read one conversation from a team chat and list what people put forward in it, so Reintersect can tell whether the team agreed on a proposal.",
      `List the messages that put something forward that the others respond to, oldest first, at most ${SETTLED_PROPOSALS_MAX}: the ones that matter for where the conversation stands, always including the newest one anyone responded to. proposals is empty when nobody puts anything forward.`,
      "proposalId is the message that puts it forward. kind says what it is. Only these are team proposals:",
      "- plan: what the team will do or how it will do it, including another company's team in a shared channel saying what they will do;",
      "- choice: a product or technical choice, or picking between options;",
      "- priority: what the team does first or what matters most;",
      "- defer: work the team will put off, park or stop doing;",
      "- way_of_working: how the team works from now on.",
      "These are never a team proposal, whatever words follow them:",
      "- principle: a view, direction, vision or framing people like or brainstorm that leaves nobody bound to a concrete action, owner or next step (yeah that'd be cool, we should totally do that someday). Agreeing in principle isn't agreeing to act;",
      "- task_request: one person asking another to do something and them taking it on (can you look at this, on it, I'll add it to the list): that's a commitment;",
      "- status_update: someone reporting progress or something already done, and others acknowledging it (nice, sounds great, ok fantastic);",
      "- answer: a question answered, or an explanation of how something already works, followed by thanks or ok;",
      "- opinion: agreeing with an opinion or observation that commits nobody to anything, including a view of where the project stands or a call to drop an argument;",
      "- logistics: personal or meeting logistics: calls, times, pings, where someone is, getting together, asking for permission or a favour, arranging a payment, or when to contact someone outside the team;",
      "- joke: jokes and banter.",
      "commits is true only when the people involved commit to act on it: the replies take it as what will now happen. Agreeing in principle, liking an idea, or brainstorming where nobody commits to act is false. When the only acceptance is a short ok or a reaction, be sure the thing accepted is a team proposal before saying true.",
      "acceptanceIds lists the later messages where someone other than the person who proposed it clearly accepts it: says yes to it, agrees to go ahead with it or picks it. Passing it on to someone else, remarking that it is happening now, or joking about it isn't accepting it. The proposer agreeing with themselves never counts. Leave it empty when nobody else accepted it in a message.",
      "objectionIds lists the later messages that push back on this proposal, doubt it or reopen it: a proposal still being argued, or one someone pushed back on after it was accepted, including the person who accepted it later saying they aren't sure or haven't decided after all. Complaints, jokes or new questions about the wider topic that don't question this proposal aren't objections, even weeks later.",
      "statement says the proposal in one plain sentence, as the decision the team made or would make.",
    ],
    withReactionsShown(input),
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
      `Write one line that says where this conversation stands now: at most ${LINE_MAX_LENGTH} characters, present tense, no trailing period, no dashes. Keep it short and plain.`,
      "People see the line under the title, next to the status. Lead with the outcome or the next step and who has it: what was found, decided or finished, what is blocking it, who is doing what, or what is still open and why. Name a person only when they own the next step or someone is waiting on them, and never list who took part.",
      "Never repeat or paraphrase the title or the status: refer to what the title names in a word or two rather than repeating its words. When the status is waiting, the reader already sees who it waits on, so say what they have to answer or decide. When it is done, agreed or decided, never describe the work as still underway.",
      "Never write a line that only says nothing is happening or something is missing, such as no next step, nothing pending, still open, awaiting a reply, work continuing or details not given. When nothing stands beyond the title and the status, say in plain words what the latest message adds or asks, without describing the message itself.",
      "show is true only when the line tells a reader something the title and the status don't: an outcome, what is blocking it, who owns the next step or is doing the work, or a specific point that is still open. It is false when the line only restates the title or the status, names who asked, reported or shared something, or describes the messages rather than the work.",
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
