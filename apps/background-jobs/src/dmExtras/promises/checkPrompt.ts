import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import {
  displayName,
  modelText,
  PROMISE_TEXT_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Option, Record, Schema } from "effect";
import { localStamp } from "./due.ts";

export const PromiseCheckAnswerSchema = Schema.Struct({
  verdict: Schema.Literal("stands", "moved", "closed", "done", "not_a_promise").annotations({
    description: "Where the promise stands now",
  }),
  evidenceMessageId: Schema.NullOr(Schema.String).annotations({
    description:
      "The id of the one later message that shows a moved, closed or done verdict. null for stands; optional for not_a_promise",
  }),
  text: Schema.NullOr(Schema.String).annotations({
    description:
      "For moved only: the promise as it now stands, in one short sentence that starts with a verb. null otherwise",
  }),
  due: Schema.NullOr(
    Schema.Struct({
      date: Schema.String.annotations({
        description: "The day it is now due, as YYYY-MM-DD in the owner's time zone",
      }),
      time: Schema.NullOr(
        Schema.String.annotations({
          description: "The time it is now due, as 24-hour HH:MM in the owner's time zone",
        }),
      ),
    }),
  ).annotations({
    description:
      "For moved only: when it is now due, or null when it no longer has a date. null otherwise",
  }),
  kind: Schema.NullOr(Schema.Literal("joke", "conditional", "noise")).annotations({
    description: "For not_a_promise only: why the line never was a promise. null otherwise",
  }),
  confidence: Schema.Number.annotations({
    description: "How sure you are of the verdict, from 0 to 1",
  }),
});

export type PromiseCheckAnswer = typeof PromiseCheckAnswerSchema.Type;

export interface CheckedPromise {
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueAt: string | null;
  readonly saidAt: string;
  readonly messageId: string | null;
  readonly changed: boolean;
}

export interface PromiseCheckPromptInput {
  readonly source: PromiseSource;
  readonly at: string;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly promise: CheckedPromise;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly omitted: number;
}

const ATTACHMENT_NAME_MAX = 80;

const SOURCE_TEXT: Readonly<Record<PromiseSource, string>> = {
  dm: "a direct conversation between two people",
  circleChat: "a team chat",
  call: "a call, followed by what was written after it",
};

const ownerZone = ({ timeZones, promise }: PromiseCheckPromptInput) =>
  Option.getOrNull(Record.get(timeZones, promise.ownerId));

const attachmentMark = ({ kind, name }: ChatMessage["attachments"][number]) =>
  name === undefined
    ? `[attached: ${kind}]`
    : `[attached: ${kind} ${Array.join(Array.take(Array.fromIterable(name), ATTACHMENT_NAME_MAX), "")}]`;

const spokenText = (message: ChatMessage) =>
  Array.join(
    Array.filter(
      [
        modelText({ text: message.text, attachments: [] }),
        ...Array.map(message.attachments, attachmentMark),
      ],
      (part) => part !== "",
    ),
    " ",
  );

const messageLine = (input: PromiseCheckPromptInput, message: ChatMessage) => {
  const mark = message.id === input.promise.messageId ? "PROMISE " : "";
  const reply = message.replyToId === undefined ? "" : ` (reply to ${message.replyToId})`;

  return `${mark}[${message.id}] ${localStamp(Date.parse(message.createdAt), ownerZone(input))} ${displayName(input.people, message.authorId)} (${message.authorId})${reply}: ${spokenText(message)}`;
};

const omittedLine = (omitted: number) =>
  `(${omitted} older ${omitted === 1 ? "message" : "messages"} said after the promise ${omitted === 1 ? "is" : "are"} left out here)`;

const transcript = (input: PromiseCheckPromptInput) => {
  const saidAtMs = Date.parse(input.promise.saidAt);
  const [upToPromise, since] = Array.partition(
    input.messages,
    (message) => message.id !== input.promise.messageId && Date.parse(message.createdAt) > saidAtMs,
  );

  return [
    ...Array.map(upToPromise, (message) => messageLine(input, message)),
    ...(input.omitted > 0 ? [omittedLine(input.omitted)] : []),
    ...Array.map(since, (message) => messageLine(input, message)),
  ];
};

const personText = (input: PromiseCheckPromptInput, personId: string) =>
  `${displayName(input.people, personId)} (${personId})`;

const promiseLines = (input: PromiseCheckPromptInput) => {
  const { promise } = input;
  const zone = ownerZone(input);
  const madeTo = Array.filter(
    Array.dedupe(promise.counterpartIds),
    (personId) => personId !== promise.ownerId,
  );
  const to = Array.isNonEmptyReadonlyArray(madeTo)
    ? ` to ${Array.join(
        Array.map(madeTo, (personId) => personText(input, personId)),
        ", ",
      )}`
    : "";
  const due = Option.match(Option.fromNullable(promise.dueAt), {
    onNone: () => "no due date",
    onSome: (dueAt) => `due ${localStamp(Date.parse(dueAt), zone)}`,
  });
  const where = Option.match(Option.fromNullable(promise.messageId), {
    onNone: () => "",
    onSome: (messageId) => ` in message ${messageId}`,
  });

  return [
    `- made by ${personText(input, promise.ownerId)}${to}`,
    `- stored as: "${promise.text}"`,
    `- ${due}`,
    `- said ${localStamp(Date.parse(promise.saidAt), zone)}${where}`,
    ...(promise.changed
      ? ["- its owner has already re-dated or reworded it, so it is a real promise"]
      : []),
  ];
};

export const promiseCheckPrompt = (input: PromiseCheckPromptInput) =>
  Array.join(
    [
      `You take a second, careful look at one promise from ${SOURCE_TEXT[input.source]}, just before the person who made it is reminded about it. Read the line that made the promise and everything said since, then say where the promise stands now.`,
      "Answer with exactly one verdict:",
      '- "stands": it is a real promise and nothing said since changes it. Choose this whenever you are not sure.',
      '- "moved": the owner re-dated it or changed what is promised in a later message ("actually I can\'t do Friday, Monday instead").',
      '- "closed": the owner took it back in a later message ("scratch that, I can\'t after all") or handed the work to Reintersect, the team\'s AI agent ("@Reintersect can you take this one"), or a person it was made to released it: said the promised thing is no longer needed at all ("no need any more, found it"), said they did it themselves ("all good, handled it myself"), or told the owner to leave it ("leave it as it was").',
      '- "done": a later message shows the promised thing happened. The owner says so or does it ("sent", "here it is" with the file or link attached), or a person it was made to confirms it ("got it, thanks").',
      '- "not_a_promise": the line never was a commitment. Set kind to "joke" for a joke, sarcasm or a figure of speech ("I\'ll eat my hat if that ships on time"), to "conditional" for an offer that hung on something that then did not happen or was turned down ("I can take a look if you want" answered with "no need"), or to "noise" for a fragment of talk with no commitment in it, usually from a call transcript ("yeah I\'ll, um, let me share my screen"). Use "noise" too for a line that was never work owed to anyone: where someone is going or when they arrive ("nearly there"), a sign-off ("I\'ll let you go"), venting ("I\'m tearing this whole thing out" said in frustration), musing or an idea floated ("would be cool to build a timeline view one day"), or a small thing done on the spot ("I\'ll skim the article later").',
      "evidenceMessageId is the id of the one later message that shows a moved, closed or done verdict. It must be a message said after the promise's own line. It is null for stands. For not_a_promise it is null, or the id of the message that shows the condition did not come true.",
      "Only the owner can move a promise or take it back. Only a person it was made to can release it. The owner or a person it was made to can show that it is done. What anyone else says changes nothing.",
      `For moved, text states the promise as it now stands in one short sentence that starts with a verb, at most ${PROMISE_TEXT_MAX_LENGTH} characters with no trailing period, and due says when it is now due: date as YYYY-MM-DD and time as 24-hour HH:MM, both in the owner's time zone, with time null when only a day was given. Work days out from the cited message's own timestamp, so "Monday" means the first Monday after it. When only the wording changed, repeat the due it already has. due is null only when the promise no longer has a date. text and due are null for every other verdict.`,
      'A release must be about the whole promised thing. "No need to rush" and "no need to reply tonight" change nothing, and "don\'t bother with the cover page" drops only part of it.',
      'done must be about this promise and all of it. "Sent" about something else, a plan to do it soon ("sending it in a minute"), a part of it ("first half is up") and a nudge from someone else all leave it standing.',
      "A conditional offer that the other person accepted, or whose condition came true or is still open, is a real promise and stands. A promise whose due time passed with nothing said still stands.",
      "confidence is how sure you are of the verdict, between 0 and 1. kind is null unless the verdict is not_a_promise.",
      "",
      `Now: ${localStamp(Date.parse(input.at), ownerZone(input))}`,
      `Every time below is in the owner's time zone (${ownerZone(input) ?? "UTC"}).`,
      "",
      "The promise:",
      ...promiseLines(input),
      "",
      input.promise.messageId === null
        ? "Messages, oldest first:"
        : "Messages, oldest first. The line marked PROMISE is the one that made it:",
      ...transcript(input),
    ],
    "\n",
  );
