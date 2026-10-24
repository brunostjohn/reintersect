import type { ChatMessage, People, StatusSet } from "@reintersect/chat-structuring/contract";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { PromptParts } from "./cache.ts";
import { cardText } from "@reintersect/chat-structuring/contract";
import { Array, Option, Schema } from "effect";
import { joinPromptParts } from "./cache.ts";
import { labelAlias, messageLine } from "./render.ts";

export const STRUCTURING_ASSIGN_PROMPT_VERSION = "2026-10-22.6";

export const STRUCTURING_ASSIGN_PROMPT_NAME = "circle_chat_assign";

export const PromiseActSchema = Schema.Literal(
  "none",
  "commitment",
  "change",
  "release",
  "completion",
);

export type PromiseAct = typeof PromiseActSchema.Type;

const PLACEMENT_FIELDS = {
  message: Schema.String.annotations({
    description: "The alias of a message from the list to place, such as M38",
  }),
  conversation: Schema.String.annotations({
    description: "C<n> for a listed conversation, N<n> for a new one, or smalltalk",
  }),
  confidence: Schema.Number.annotations({
    description: "How sure you are about this placement, from 0 to 1",
  }),
};

const PROMISE_FIELDS = {
  promise: PromiseActSchema.annotations({
    description:
      "What the message does to a promise between people: commitment, change, release, completion or none",
  }),
  promiseConfidence: Schema.Number.annotations({
    description: "How sure you are about promise, from 0 to 1",
  }),
};

const ASSIGNMENTS_DESCRIPTION = "Exactly one entry for every message in the list to place";

const NewConversationsSchema = Schema.Array(
  Schema.Struct({
    key: Schema.String.annotations({ description: "N<n>, as used in the assignments" }),
    titleHint: Schema.String.annotations({
      description: "A short working title in sentence case, at most 60 characters",
    }),
  }),
).annotations({ description: "One entry for every N<n> used in the assignments" });

export const AssignModelOutputSchema = Schema.Struct({
  assignments: Schema.Array(Schema.Struct({ ...PLACEMENT_FIELDS, ...PROMISE_FIELDS })).annotations({
    description: ASSIGNMENTS_DESCRIPTION,
  }),
  newConversations: NewConversationsSchema,
});

export const AssignPlacementOutputSchema = Schema.Struct({
  assignments: Schema.Array(Schema.Struct(PLACEMENT_FIELDS)).annotations({
    description: ASSIGNMENTS_DESCRIPTION,
  }),
  newConversations: NewConversationsSchema,
});

type PlacementAnswer = (typeof AssignPlacementOutputSchema.Type)["assignments"][number];

type PromiseAnswer = Omit<
  (typeof AssignModelOutputSchema.Type)["assignments"][number],
  keyof PlacementAnswer
>;

export interface AssignModelOutput {
  readonly assignments: ReadonlyArray<PlacementAnswer & Partial<PromiseAnswer>>;
  readonly newConversations: typeof NewConversationsSchema.Type;
}

export const assignPromptVersion = (promiseActs: boolean) =>
  promiseActs
    ? STRUCTURING_ASSIGN_PROMPT_VERSION
    : `${STRUCTURING_ASSIGN_PROMPT_VERSION}-placement`;

export interface AssignAliases {
  readonly cards: ReadonlyMap<string, string>;
  readonly messages: ReadonlyMap<string, string>;
  readonly targets: ReadonlyArray<string>;
}

export interface AssignPrompt {
  readonly prompt: string;
  readonly parts: PromptParts;
  readonly aliases: AssignAliases;
}

export type AssignPromptRequest = Pick<
  PlacementRequest,
  "atMs" | "cards" | "stream" | "targets" | "lookahead" | "labels"
>;

export interface AssignPromptOptions {
  readonly request: AssignPromptRequest;
  readonly people: People;
  readonly statuses: Option.Option<StatusSet>;
  readonly promiseActs?: boolean;
}

const PLACEMENT_INSTRUCTIONS = [
  "You file a team's group chat into conversations.",
  "A conversation is one topic the team is working through: a question, a plan, a problem or a piece of work.",
  "Below are the conversations that are live or might be resuming (C1, C2, ...), then the recent chat oldest first (M1, M2, ...), then the messages to place, then later messages for context only (L1, L2, ...).",
  "Place every message in the list to place:",
  "- use C<n> when it continues that conversation, even after a long gap;",
  "- use N<n> when it starts a new topic, and give the same N<n> to every listed message that belongs to that new topic;",
  "- use smalltalk for greetings, jokes, banter and chatter that isn't about work, including personal plans and errands (food, travel, getting somewhere, where someone is) and a run of jokes that has left the work behind. A single quip inside a work exchange stays with that work.",
  "Place a message by what it is about, not by which conversation is active. A message about a different subject from the active conversation (another bug, a separate idea or question, a note about something else) starts a new topic, even in the middle of a conversation and from the same people. A follow-up on the same work stays with it, including an extra ask, a detail, a doc or a reaction to it. Words like btw, side note, different one, unrelated or I just remembered often introduce a new topic, so check what follows them.",
  "Before starting a new conversation, check the listed conversations and the chat for one about the same question, plan, problem or piece of work: a message that continues it belongs there, even in other words or when it names a person or customer differently.",
  "A reply to a message usually belongs to that message's conversation. Only start a new conversation from a reply when it clearly changes topic.",
  "A short reaction, exclamation or thanks with nothing else in it (👍, 🙏, 🎉, nice, neat, ty, ok, lol, shoutout) reacts to a message, usually the one just before it: file it with that message's conversation, so it is smalltalk only when that message is small talk. When it names what it reacts to (oh nice, the image fix landed), file it with the conversation about that.",
  "A message that is only an image, a video, a file or a link can't be read: file it with what its author was just talking about or with the message it replies to, and never start a new conversation from it alone.",
  "When someone new joins the circle, the hellos to and from them are a conversation of their own, a welcome. Everyday greetings stay smalltalk.",
  "A link to another Reintersect conversation means see also. It doesn't make the message part of that conversation.",
  "Confidence is your probability that the placement is right. Use less than 0.7 when you're unsure, including when a message could either continue a conversation or start a new topic.",
  "Labels in square brackets show where earlier messages were filed. Never invent aliases.",
];

const PROMISE_INSTRUCTIONS = [
  "Also say what each message to place does to a promise, a piece of work one person takes on for someone else that a teammate would want tracked until it is done:",
  "- commitment when its author takes on such work, however casually: I'll send it Friday, on it, will look tonight, I'll chase the supplier. Not where someone is going or when they'll arrive, sign-offs, jokes, sarcasm or venting, musing or trying, or something done right away in the chat;",
  "- change when its author moves, renegotiates or backs out of something they committed to, or hands it to Reintersect;",
  "- release when someone lets another person off something that person committed to, including saying they did it themselves or to leave it;",
  "- completion when its author says a thing they committed to is done;",
  "- none for everything else, including questions about whether someone will do something, plans the whole group shares, and statements about other people.",
  "promiseConfidence is your probability that the promise answer is right. The promise answer never changes where a message is placed.",
];

const section = (title: string, lines: ReadonlyArray<string>, empty: string) =>
  `## ${title}\n${Array.isNonEmptyReadonlyArray(lines) ? Array.join(lines, "\n") : empty}`;

export const buildAssignPrompt = ({
  request,
  people,
  statuses,
  promiseActs = true,
}: AssignPromptOptions): AssignPrompt => {
  const at = new Date(request.atMs).toISOString();
  const cardAliases = new Map(
    Array.map(request.cards, ({ id }, index) => [id, `C${index + 1}`] as const),
  );
  const streamAliases = Array.map(
    request.stream,
    ({ id }, index) => [id, `M${index + 1}`] as const,
  );
  const lookaheadAliases = Array.map(
    request.lookahead,
    ({ id }, index) => [id, `L${index + 1}`] as const,
  );
  const messageAliases = new Map([...streamAliases, ...lookaheadAliases]);
  const targets = Array.filterMap(request.targets, ({ id }) =>
    Option.fromNullable(messageAliases.get(id)),
  );
  const line = (message: ChatMessage) =>
    messageLine({
      people,
      alias: messageAliases.get(message.id) ?? message.id,
      message,
      messageAliases,
      label: Option.some(
        labelAlias({ label: Option.fromNullable(request.labels.get(message.id)), cardAliases }),
      ),
    });
  const parts = {
    prefix: Array.join(
      [
        Array.join([...PLACEMENT_INSTRUCTIONS, ...(promiseActs ? PROMISE_INSTRUCTIONS : [])], "\n"),
        section(
          "Conversations",
          Array.map(request.cards, (card) =>
            cardText({
              card,
              label: cardAliases.get(card.id) ?? card.id,
              at,
              people,
              statuses: Option.getOrUndefined(statuses),
            }),
          ),
          "No conversations yet.",
        ),
      ],
      "\n\n",
    ),
    suffix: `\n\n${Array.join(
      [
        section("Chat", Array.map(request.stream, line), "No messages yet."),
        section("Place these messages", [Array.join(targets, ", ")], ""),
        section("Later messages", Array.map(request.lookahead, line), "None."),
      ],
      "\n\n",
    )}`,
  } satisfies PromptParts;

  return {
    prompt: joinPromptParts(parts),
    parts,
    aliases: {
      cards: new Map(
        Array.map(Array.fromIterable(cardAliases), ([id, alias]) => [alias, id] as const),
      ),
      messages: new Map(
        Array.map(Array.fromIterable(messageAliases), ([id, alias]) => [alias, id] as const),
      ),
      targets,
    },
  };
};

export interface AssignRepairOptions {
  readonly prompt: string;
  readonly output: AssignModelOutput;
  readonly errors: ReadonlyArray<string>;
}

export type AssignRepairSuffixOptions = Omit<AssignRepairOptions, "prompt">;

export const assignRepairSuffix = ({ output, errors }: AssignRepairSuffixOptions) =>
  `\n\n${Array.join(
    [
      section(
        "Your previous answer had problems",
        Array.map(errors, (error) => `- ${error}`),
        "",
      ),
      `Previous answer: ${JSON.stringify(output)}`,
      "Answer again, placing every message in the list exactly once and using only the aliases above.",
    ],
    "\n\n",
  )}`;

export const buildAssignRepairPrompt = ({ prompt, ...repair }: AssignRepairOptions) =>
  `${prompt}${assignRepairSuffix(repair)}`;
