import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import type { OpenPromise } from "./prompt.ts";
import type { ExtractedPromise } from "./types.ts";
import { modelText } from "@reintersect/chat-structuring/contract";
import { Array, Option, Record } from "effect";
import { localStamp } from "./due.ts";
import {
  PROMISE_JEV_GATE_BEFORE_MESSAGES,
  PROMISE_JEV_KEY_BEFORE_MESSAGES,
  PROMISE_JEV_STATE_MESSAGE_MAX_CHARS,
} from "./jevQuestions.ts";
import { mayChangePromise, mayReleasePromise } from "./problems.ts";

const WHERE: Readonly<Record<PromiseSource, string>> = {
  dm: "a direct conversation between two people",
  circleChat: "a team chat",
  call: "a call transcript",
};

const UNKNOWN_PERSON = "Someone";

const clip = (text: string) =>
  text.length <= PROMISE_JEV_STATE_MESSAGE_MAX_CHARS
    ? text
    : `${text.slice(0, PROMISE_JEV_STATE_MESSAGE_MAX_CHARS - 1)}…`;

interface Cast {
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
}

const readerOf = ({ people, timeZones }: Cast) => {
  const nameOf = (personId: string) =>
    Option.getOrElse(Record.get(people, personId), () => UNKNOWN_PERSON);

  return {
    nameOf,
    entryOf: (message: ChatMessage) => ({
      author: nameOf(message.authorId),
      text: clip(modelText(message).trim()),
    }),
    stampOf: (ownerId: string, atMs: number) =>
      localStamp(atMs, Option.getOrNull(Record.get(timeZones, ownerId))),
  };
};

export interface PromiseKeyJevStateOptions extends Cast {
  readonly source: PromiseSource;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly promise: Pick<
    ExtractedPromise,
    "messageId" | "ownerId" | "counterpartIds" | "text" | "dueAt"
  >;
}

export const promiseKeyJevState = ({
  source,
  messages,
  promise,
  ...cast
}: PromiseKeyJevStateOptions) => {
  const { nameOf, entryOf, stampOf } = readerOf(cast);
  const position = Array.findFirstIndex(messages, ({ id }) => id === promise.messageId);

  return {
    where: WHERE[source],
    line: Option.match(
      Option.flatMap(position, (index) => Array.get(messages, index)),
      {
        onNone: () => ({ author: nameOf(promise.ownerId), text: "" }),
        onSome: entryOf,
      },
    ),
    before: Option.match(position, {
      onNone: () => [],
      onSome: (index) =>
        Array.map(
          Array.takeRight(Array.take(messages, index), PROMISE_JEV_KEY_BEFORE_MESSAGES),
          entryOf,
        ),
    }),
    after: Option.getOrNull(
      Option.map(
        Option.flatMap(position, (index) => Array.get(messages, index + 1)),
        entryOf,
      ),
    ),
    promise: {
      text: promise.text,
      due: Option.getOrNull(
        Option.map(promise.dueAt, (dueAt) => stampOf(promise.ownerId, dueAt.getTime())),
      ),
      made_to: Array.map(promise.counterpartIds, nameOf),
    },
  };
};

export type PromiseKeyJevState = ReturnType<typeof promiseKeyJevState>;

type Whose = "author" | "other";

const whoseFor = (promise: OpenPromise, message: ChatMessage): Option.Option<Whose> => {
  if (mayChangePromise(promise.ownerId, message)) return Option.some("author");

  return mayReleasePromise(promise, message) ? Option.some("other") : Option.none();
};

export interface PromiseGateJevStateOptions extends Cast {
  readonly source: PromiseSource;
  readonly message: ChatMessage;
  readonly earlier: ReadonlyArray<ChatMessage>;
  readonly open: ReadonlyArray<OpenPromise>;
}

export const promiseGateJevState = ({
  source,
  message,
  earlier,
  open,
  ...cast
}: PromiseGateJevStateOptions) => {
  const { nameOf, entryOf, stampOf } = readerOf(cast);

  return {
    where: WHERE[source],
    line: entryOf(message),
    before: Array.map(Array.takeRight(earlier, PROMISE_JEV_GATE_BEFORE_MESSAGES), entryOf),
    open_promises: Array.filterMap(open, (promise) =>
      Option.map(whoseFor(promise, message), (whose) => ({
        whose,
        by: nameOf(promise.ownerId),
        made_to: Array.map(promise.counterpartIds, nameOf),
        text: promise.text,
        due: Option.getOrNull(
          Option.map(Option.fromNullable(promise.dueAt), (dueAt) =>
            stampOf(promise.ownerId, Date.parse(dueAt)),
          ),
        ),
      })),
    ),
  };
};

export type PromiseGateJevState = ReturnType<typeof promiseGateJevState>;
