import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import {
  displayName,
  modelText,
  PROMISE_TEXT_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Option, Record, Schema } from "effect";
import { localStamp } from "./due.ts";

export const PromiseAnswerSchema = Schema.Struct({
  promises: Schema.Array(
    Schema.Struct({
      key: Schema.String.annotations({
        description: "Your label for this entry: N1 for the first you return, N2 for the next",
      }),
      messageId: Schema.String.annotations({
        description: "The id of the target message that makes the promise",
      }),
      ownerId: Schema.String.annotations({
        description: "The id of the person who made the promise",
      }),
      counterpartIds: Schema.Array(
        Schema.String.annotations({ description: "A person id from the people list" }),
      ).annotations({ description: "The people the promise was made to" }),
      text: Schema.String.annotations({
        description: "What was promised, in one short sentence that starts with a verb",
      }),
      due: Schema.NullOr(
        Schema.Struct({
          date: Schema.String.annotations({
            description: "The day it is due, as YYYY-MM-DD in the owner's time zone",
          }),
          time: Schema.NullOr(
            Schema.String.annotations({
              description: "The time it is due, as 24-hour HH:MM in the owner's time zone",
            }),
          ),
        }),
      ).annotations({ description: "When it is due, or null when no time was given" }),
      confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
      replaces: Schema.NullOr(Schema.String).annotations({
        description:
          "The earlier promise this entry re-dates or rewords: an open promise such as P1, or the key of an earlier entry such as N1. null for a new promise",
      }),
    }),
  ).annotations({ description: "One entry per promise, or an empty list when there are none" }),
  withdrawals: Schema.Array(
    Schema.Struct({
      messageId: Schema.String.annotations({
        description: "The id of the target message that takes the promise back or releases it",
      }),
      promise: Schema.String.annotations({
        description:
          "The promise taken back or released: an open promise such as P1, or the key of an earlier entry such as N1",
      }),
      confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
    }),
  ).annotations({
    description: "One entry per promise a target message takes back or releases, or an empty list",
  }),
});

export type PromiseAnswer = typeof PromiseAnswerSchema.Type;

export interface OpenPromise {
  readonly alias: string;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueAt: string | null;
  readonly saidAt: string;
}

export interface PromiseTarget {
  readonly message: ChatMessage;
  readonly context: ReadonlyArray<ChatMessage>;
  readonly canChange: ReadonlyArray<string>;
  readonly canRelease: ReadonlyArray<string>;
}

export interface PromisePromptInput {
  readonly source: PromiseSource;
  readonly at: string;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly targets: ReadonlyArray<PromiseTarget>;
  readonly openPromises: ReadonlyArray<OpenPromise>;
}

const SOURCE_TEXT: Readonly<Record<PromiseSource, string>> = {
  dm: "a direct conversation between two people",
  circleChat: "a team chat",
  call: "a call transcript",
};

const zoneOf = (input: PromisePromptInput, personId: string) =>
  Option.getOrNull(Record.get(input.timeZones, personId));

const messageLine = (input: PromisePromptInput, message: ChatMessage) =>
  `  [${message.id}] ${localStamp(Date.parse(message.createdAt), zoneOf(input, message.authorId))} ${displayName(input.people, message.authorId)} (${message.authorId}): ${modelText(message)}`;

const targetBlock = (input: PromisePromptInput, target: PromiseTarget, index: number) => [
  `Target ${index + 1}`,
  ...(Array.isNonEmptyReadonlyArray(target.context)
    ? ["  context:", ...Array.map(target.context, (message) => messageLine(input, message))]
    : []),
  "  message:",
  messageLine(input, target.message),
  ...(Array.isNonEmptyReadonlyArray(target.canChange)
    ? [`  can change: ${Array.join(target.canChange, ", ")}`]
    : []),
  ...(Array.isNonEmptyReadonlyArray(target.canRelease)
    ? [`  can release: ${Array.join(target.canRelease, ", ")}`]
    : []),
];

const personLine = (input: PromisePromptInput, [id, name]: readonly [string, string]) =>
  `- ${name} (${id}), time zone ${zoneOf(input, id) ?? "UTC"}`;

const knownNames = (input: PromisePromptInput, ids: ReadonlyArray<string>) =>
  Array.filterMap(ids, (id) => Record.get(input.people, id));

const openPromiseLine = (input: PromisePromptInput, promise: OpenPromise) => {
  const zone = zoneOf(input, promise.ownerId);
  const owner = Option.getOrElse(Record.get(input.people, promise.ownerId), () => "Someone");
  const said = localStamp(Date.parse(promise.saidAt), zone);
  const due = Option.match(Option.fromNullable(promise.dueAt), {
    onNone: () => "no due date",
    onSome: (dueAt) => `due ${localStamp(Date.parse(dueAt), zone)}`,
  });
  const counterparts = knownNames(input, promise.counterpartIds);
  const to = Array.isNonEmptyReadonlyArray(counterparts)
    ? ` to ${Array.join(counterparts, ", ")}`
    : "";

  return `- ${promise.alias}: ${owner}${to}, said ${said}: "${promise.text}", ${due}`;
};

const openPromiseLines = (input: PromisePromptInput) =>
  Array.isNonEmptyReadonlyArray(input.openPromises)
    ? [
        "",
        "Open promises (made earlier and still open, with times in the owner's time zone):",
        ...Array.map(input.openPromises, (promise) => openPromiseLine(input, promise)),
      ]
    : [];

export const promisePrompt = (input: PromisePromptInput) =>
  Array.join(
    [
      `You find promises in ${SOURCE_TEXT[input.source]}: someone commits to doing something for someone else, such as "I'll send the deck Friday" or "on it, you'll have it tomorrow".`,
      "Return one entry for each promise made in a target message. Context messages only explain the targets; never return a promise from a context message.",
      "ownerId is the person who made the promise, which is the author of the target message. counterpartIds are the people it was made to, taken from the people list; never include the owner.",
      `text says what was promised in one short sentence that starts with a verb, such as "Send the launch deck to Kai": at most ${PROMISE_TEXT_MAX_LENGTH} characters, no trailing period.`,
      "due is when it is due: date as YYYY-MM-DD and time as 24-hour HH:MM, both in the owner's time zone, with time null when only a day was given. Work days out from the target message's own timestamp, so \"Friday\" means the first Friday after it. due is null when no time was given.",
      'When only a week is named ("next week", "end of the week"), due is the Friday of that week. A vague span ("soon", "in a bit", "next sprint", "at some point") is no time, so due is null.',
      'Leave out offers nobody has taken up ("I can take a look if you want", "want me to do it?"), questions, vague plans with no commitment ("we should look at that at some point", "maybe, I\'ll see how the day goes"), things already done, and promises made on someone else\'s behalf.',
      'A commitment that hangs on a condition is not a promise while the condition is open: "if the tests are still red tomorrow I\'ll revert it", "I\'ll order them if finance says yes", "I\'ll run it if nobody else will". Leave it out. When the offer is taken up or the condition is met and the same person then commits in a later target message ("yes please" answered with "ok, I\'ll do it this afternoon"), return the promise on that later message.',
      'Leave out figures of speech, jokes and sarcasm that only look like a commitment ("I\'ll give you that", "I\'ll drink to that", "sure, I\'ll just rebuild the whole thing tonight"), and a vow about one\'s own habits that is made to nobody ("I swear I\'ll never skip a code review again").',
      'In a call transcript, leave out what the speaker is about to do in the call itself ("let me pull that up", "one sec, I\'ll share it", "I\'ll start again"), filler and half sentences that promise nothing, and a plan the group is only describing ("then we ship it on Tuesday"). A commitment said haltingly, with fillers or restarts, is still a promise, and one that runs across two turns by the same speaker is one promise: return it once.',
      "confidence is between 0 and 1. When you are not sure a line is a real commitment to someone, leave it out.",
      'Give every entry a key: N1 for the first, N2 for the next, and so on. A person can change or take back their own earlier promise in a later target message. The earlier promise is either an open promise listed under that target\'s "can change", or an entry you returned for an earlier target message by the same person.',
      'When a target message moves the date of an earlier promise or changes what is promised ("actually I can\'t do Friday, Monday instead"), return an entry on that target message that states the promise as it now stands, with its full text and its new due, and set replaces to the earlier promise: P1, or the key N1. Still return the earlier entry for its own message. replaces is null for a promise that is new.',
      'When a target message takes an earlier promise back ("scratch that, I can\'t after all", "forget it"), add it to withdrawals with the target message\'s id and the promise it takes back, and return no entry for it.',
      'The person a promise was made to can release it. When a target message by that person says the promised thing is no longer needed at all ("no need any more, found it", "don\'t bother, it\'s sorted"), add it to withdrawals with that target message\'s id. The promise is either listed under that target\'s "can release", or an entry you returned for an earlier target message that was made to this person.',
      'When the owner answers a release in a target message ("ok, thanks", "great, one less thing"), that is the owner taking the promise back: add a withdrawal on the owner\'s message naming the promise. This is how a promise made to several people closes when one of them says it is no longer needed.',
      'A release must be about the whole promised thing. "No need to rush" and "no need to reply tonight" change nothing. "Don\'t bother with the cover page" drops only part of it and is not a release.',
      "Nobody else can change, take back or release a promise: only its owner can change it or take it back, and only a person it was made to can release it. A person who refuses to move a date, or only mentions the promise, changes nothing. Return empty lists when there is nothing.",
      "",
      `Now: ${input.at}`,
      "People:",
      ...Array.map(Record.toEntries(input.people), (entry) => personLine(input, entry)),
      ...openPromiseLines(input),
      "",
      ...Array.flatMap(input.targets, (target, index) => targetBlock(input, target, index)),
    ],
    "\n",
  );
