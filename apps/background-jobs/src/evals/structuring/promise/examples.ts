import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type {
  PromiseCase,
  PromiseClosed,
  PromiseClosureRoute,
  PromiseExample,
  PromiseGold,
  PromiseLine,
  PromisePerson,
  PromiseSet,
  PromiseStored,
  PromiseStoredCase,
  PromiseStoredExpectation,
} from "#evals/structuring/promise/types";
import { createHash } from "node:crypto";
import { Array, Duration, Option, Order, Record } from "effect";
import { callTurns } from "#dmExtras/promises/call";
import { resolveDue } from "#dmExtras/promises/due";
import { HELDOUT_CASES } from "#evals/structuring/promise/heldout/index";
import { HELDOUT_PEOPLE, TUNING_PEOPLE } from "#evals/structuring/promise/people";
import { TUNING_CASES } from "#evals/structuring/promise/tuning/index";

export const PROMISE_SET_VERSION = "2026-10-22.3";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const SEGMENT_MS = Duration.toMillis(Duration.seconds(6));

const ID_LENGTH = 24;

type Cast = Readonly<Record<string, PromisePerson>>;

export const promiseCases = (set: PromiseSet) => (set === "tuning" ? TUNING_CASES : HELDOUT_CASES);

export const promiseCast = (set: PromiseSet): Cast =>
  set === "tuning" ? TUNING_PEOPLE : HELDOUT_PEOPLE;

const startMs = ({ day, time }: PromiseCase) => Date.parse(`${day}T${time}:00.000Z`);

const productionLikeId = (seed: string) =>
  `c${BigInt(`0x${createHash("sha256").update(seed).digest("hex")}`)
    .toString(36)
    .slice(0, ID_LENGTH - 1)}`;

const lineMessageId = (testCase: PromiseCase, index: number) =>
  productionLikeId(`${testCase.id}/m${index}`);

const callIdOf = (testCase: PromiseCase) => productionLikeId(`${testCase.id}/call`);

const continuesTurn = (lines: ReadonlyArray<PromiseLine>, index: number) =>
  Option.exists(
    Option.all([Array.get(lines, index - 1), Array.get(lines, index)]),
    ([previous, current]) => previous.by === current.by,
  );

const turnStart = (lines: ReadonlyArray<PromiseLine>, index: number): number =>
  index > 0 && continuesTurn(lines, index) ? turnStart(lines, index - 1) : index;

const messageIdOf = (testCase: PromiseCase) => (index: number) =>
  testCase.source === "call"
    ? `${callIdOf(testCase)}:${turnStart(testCase.lines, index)}`
    : lineMessageId(testCase, index);

const kindOf = (cast: Cast, personId: string) =>
  Option.getOrElse(
    Option.map(Record.get(cast, personId), ({ kind }) => kind),
    () => "external" as const,
  );

const chatMessages = (testCase: PromiseCase, cast: Cast) =>
  Array.map(
    testCase.lines,
    (line, index): ChatMessage => ({
      id: lineMessageId(testCase, index),
      authorId: line.by,
      authorKind: kindOf(cast, line.by),
      createdAt: new Date(startMs(testCase) + (line.atMinute ?? index) * MINUTE_MS).toISOString(),
      text: line.text,
      ...(line.replyTo === undefined ? {} : { replyToId: lineMessageId(testCase, line.replyTo) }),
      mentions: line.mentions ?? [],
      references: [],
      attachments: [],
      reactions: [],
      source: "native",
    }),
  );

const callMessages = (testCase: PromiseCase) =>
  Array.map(
    callTurns(
      callIdOf(testCase),
      Array.map(testCase.lines, ({ by, text }, seq) => ({
        seq,
        participantId: by,
        startMs: seq * SEGMENT_MS,
        text,
      })),
    ),
    (turn): ChatMessage => ({
      id: turn.id,
      authorId: turn.participantId,
      authorKind: "member",
      createdAt: new Date(startMs(testCase) + turn.startMs).toISOString(),
      text: turn.text.trim(),
      mentions: [],
      references: [],
      attachments: [],
      reactions: [],
      source: "native",
    }),
  );

const messagesOf = (testCase: PromiseCase, cast: Cast): ReadonlyArray<ChatMessage> => {
  if (testCase.source === "call") return callMessages(testCase);

  const messages = chatMessages(testCase, cast);

  return testCase.source === "circleChat"
    ? Array.filter(messages, ({ authorKind }) => authorKind === "member")
    : messages;
};

interface PeopleOptions {
  readonly testCase: PromiseCase;
  readonly cast: Cast;
  readonly messages: ReadonlyArray<ChatMessage>;
}

const peopleOf = ({ testCase, cast, messages }: PeopleOptions): People =>
  Record.fromEntries(
    Array.filterMap(
      Array.dedupe([
        ...Array.flatMap(messages, ({ authorId, mentions }) => [authorId, ...mentions]),
        ...(testCase.present ?? []),
        ...Array.flatMap(testCase.stored ?? [], ({ by, to }) => [by, ...to]),
      ]),
      (personId) =>
        Option.map(
          Option.filter(Record.get(cast, personId), ({ kind }) => kind === "member"),
          ({ name }) => [personId, name] as const,
        ),
    ),
  );

const nowMs = (testCase: PromiseCase, messages: ReadonlyArray<ChatMessage>) =>
  testCase.source === "call"
    ? startMs(testCase)
    : Option.match(Array.last(messages), {
        onNone: () => startMs(testCase),
        onSome: ({ createdAt }) => Date.parse(createdAt) + MINUTE_MS,
      });

const goldOf = (testCase: PromiseCase) => {
  const idOf = messageIdOf(testCase);

  return Array.filterMap(testCase.lines, (line, index) =>
    Option.map(Option.fromNullable(line.promise), (label): PromiseGold => {
      const messageId = idOf(index);
      const replaced = Option.map(Option.fromNullable(label.replaces), idOf);

      return {
        messageId,
        alternateMessageIds: Array.filter(
          Array.dedupe([...Array.map(label.alsoOn ?? [], idOf), ...Option.toArray(replaced)]),
          (alternate) => alternate !== messageId,
        ),
        ownerId: line.by,
        counterpartIds: label.to,
        optionalCounterpartIds: label.maybeTo ?? [],
        text: label.text,
        names: label.names ?? [],
        due: label.due === undefined ? null : { date: label.due, time: label.time ?? null },
        softDueDate: label.softDue ?? null,
        replacesMessageId: Option.getOrNull(replaced),
      };
    }),
  );
};

const closingRoute =
  (testCase: PromiseCase, ownerId: string) =>
  (closingLine: number): PromiseClosureRoute =>
    Option.exists(Array.get(testCase.lines, closingLine), ({ by }) => by === ownerId)
      ? "owner"
      : "release";

const closedOf = (testCase: PromiseCase) => {
  const idOf = messageIdOf(testCase);

  return Array.filterMap(testCase.lines, (line, index) =>
    Option.map(
      Option.fromNullable(line.closedOn),
      (closingLine): PromiseClosed => ({
        messageId: idOf(index),
        closedMessageId: idOf(closingLine),
        ownerId: line.by,
        route: closingRoute(testCase, line.by)(closingLine),
      }),
    ),
  );
};

const saidAtMs = ({ saidDay, saidTime }: PromiseStoredCase) =>
  Date.parse(`${saidDay}T${saidTime}:00.000Z`);

const newestFirst = Order.reverse(Order.mapInput(Order.number, saidAtMs));

const expectationOf = (
  testCase: PromiseCase,
  stored: PromiseStoredCase,
): PromiseStoredExpectation | null => {
  if (stored.change === undefined) return null;

  const { kind, on, due } = stored.change;

  return {
    kind,
    messageId: messageIdOf(testCase)(on),
    dueDate: kind === "redate" ? (due ?? null) : (stored.due ?? null),
    route: kind === "close" ? closingRoute(testCase, stored.by)(on) : null,
  };
};

const storedOf = (testCase: PromiseCase) =>
  Array.map(
    Array.sort(testCase.stored ?? [], newestFirst),
    (stored, index): PromiseStored => ({
      alias: `P${index + 1}`,
      ownerId: stored.by,
      counterpartIds: stored.to,
      text: stored.text,
      dueAt: Option.getOrNull(
        Option.map(
          Option.flatMap(Option.fromNullable(stored.due), (date) =>
            resolveDue({
              due: { date, time: stored.time ?? null },
              timeZone: Option.getOrNull(Record.get(testCase.zones ?? {}, stored.by)),
              messageAtMs: saidAtMs(stored),
            }),
          ),
          (dueAt) => dueAt.toISOString(),
        ),
      ),
      dueDate: stored.due ?? null,
      saidAt: new Date(saidAtMs(stored)).toISOString(),
      expected: expectationOf(testCase, stored),
    }),
  );

const exampleOf =
  (set: PromiseSet, cast: Cast) =>
  (testCase: PromiseCase): PromiseExample => {
    const messages = messagesOf(testCase, cast);
    const people = peopleOf({ testCase, cast, messages });
    const stored = storedOf(testCase);
    const idOf = messageIdOf(testCase);

    return {
      id: `${set}/${testCase.id}`,
      set,
      kind: Array.isNonEmptyReadonlyArray(stored) ? "stored" : "window",
      source: testCase.source,
      category: testCase.category,
      at: new Date(nowMs(testCase, messages)).toISOString(),
      people,
      timeZones: Record.filter(testCase.zones ?? {}, (_, personId) => Record.has(people, personId)),
      messages,
      stored,
      gold: goldOf(testCase),
      closed: closedOf(testCase),
      decoyMessageIds: Array.dedupe(
        Array.filterMap(testCase.lines, ({ decoy }, index) =>
          Option.liftPredicate(idOf(index), () => decoy === true),
        ),
      ),
      doorFlagged: [],
    };
  };

export const promiseExamples = (set: PromiseSet): ReadonlyArray<PromiseExample> =>
  Array.map(promiseCases(set), exampleOf(set, promiseCast(set)));
