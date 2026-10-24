import type { Act } from "#contract/index";
import type { ActedMessage, ChatWorkEvidence, ChatWorkShape } from "./types.ts";
import { Array, Option, Order } from "effect";
import {
  ACKNOWLEDGING,
  ACKNOWLEDGING_EMOJI,
  DOING_CUE,
  FINISHED_CUE,
  normalizedText,
} from "#acts/index";
import { modelText } from "#contract/index";
import { ASK_ACTS, asksPerson, hasAnyAct, isPersonAuthored } from "./acted.ts";
import { agreedWithIndex } from "./replies.ts";

const NOT_A_STATEMENT: ReadonlyArray<Act> = ["question", "request", "proposal"];

const NOT_AN_ACKNOWLEDGEMENT: ReadonlyArray<Act> = [...NOT_A_STATEMENT, "disagreement"];

const ACKNOWLEDGING_ACTS: ReadonlyArray<Act> = ["acknowledgement", "agreement"];

export const REOPENS_DONE: ReadonlyArray<Act> = ["question", "proposal"];

const REOPENS_FULFILLED: ReadonlyArray<Act> = [...REOPENS_DONE, "request"];

const BARE_ASSENT: ReadonlyArray<Act> = ["agreement", "acknowledgement"];

type Cited = (entry: ActedMessage) => boolean;

interface Thread {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly cited: Cited;
  readonly targets: ReadonlyArray<Option.Option<number>>;
  readonly bursts: ReadonlyArray<number>;
}

interface Statement {
  readonly index: number;
  readonly messageIds: Array.NonEmptyReadonlyArray<string>;
  readonly closedBy: (authorId: string) => boolean;
  readonly shape: ChatWorkShape;
  readonly closesItself: Option.Option<ChatWorkShape>;
}

const byEnd = Order.mapInput(Order.number, ({ endsAt }: ChatWorkEvidence) => endsAt);

const burstStart = (acted: ReadonlyArray<ActedMessage>, index: number) =>
  Option.match(Array.get(acted, index), {
    onNone: () => index,
    onSome: ({ message }) =>
      index -
      Array.takeWhile(
        Array.reverse(Array.take(acted, index)),
        (earlier) => earlier.message.authorId === message.authorId,
      ).length,
  });

const threadOf = (acted: ReadonlyArray<ActedMessage>, cited: Cited): Thread => ({
  acted,
  cited,
  targets: Array.map(acted, (_, index) => agreedWithIndex(acted, index)),
  bursts: Array.map(acted, (_, index) => burstStart(acted, index)),
});

const respondsTo = ({ targets, bursts }: Thread, index: number, target: number) =>
  Option.exists(Option.flatten(Array.get(targets, index)), (found) =>
    Option.exists(Array.get(bursts, found), (start) =>
      Option.contains(Array.get(bursts, target), start),
    ),
  );

const textOf = ({ message }: ActedMessage) => normalizedText(modelText(message));

const promisesOrWorks = (entry: ActedMessage) =>
  Array.contains(entry.acts, "commitment") || DOING_CUE.test(textOf(entry));

export const saysFinished = (entry: ActedMessage) =>
  !(hasAnyAct(entry, NOT_A_STATEMENT) || promisesOrWorks(entry)) &&
  (entry.message.authorKind === "agent" ||
    (isPersonAuthored(entry.message) && FINISHED_CUE.test(textOf(entry))));

export const saysDoing = (entry: ActedMessage) =>
  isPersonAuthored(entry.message) &&
  !hasAnyAct(entry, NOT_A_STATEMENT) &&
  DOING_CUE.test(textOf(entry));

export const acknowledges = (entry: ActedMessage) =>
  isPersonAuthored(entry.message) &&
  !(hasAnyAct(entry, NOT_AN_ACKNOWLEDGEMENT) || promisesOrWorks(entry)) &&
  (hasAnyAct(entry, ACKNOWLEDGING_ACTS) ||
    ACKNOWLEDGING.test(textOf(entry)) ||
    ACKNOWLEDGING_EMOJI.test(entry.message.text));

export const isAcknowledgingReaction = (emoji: string) => ACKNOWLEDGING_EMOJI.test(emoji);

export const settlesWork = (entry: ActedMessage) =>
  saysFinished(entry) || Array.contains(entry.acts, "answer");

export const acknowledgesWork = (acted: ReadonlyArray<ActedMessage>, index: number) => {
  const thread = threadOf(acted, () => true);

  return (
    Option.exists(Array.get(acted, index), acknowledges) &&
    Array.some(acted, (entry, target) => settlesWork(entry) && respondsTo(thread, index, target))
  );
};

const reactedToBySomeoneElse = ({ message }: ActedMessage) =>
  Array.some(
    message.reactions,
    ({ emoji, actorIds }) =>
      isAcknowledgingReaction(emoji) && Array.some(actorIds, (id) => id !== message.authorId),
  );

const finishedStatements = ({ acted, cited }: Thread) =>
  Array.filterMap(acted, (entry, index) =>
    Option.liftPredicate(
      {
        index,
        messageIds: Array.make(entry.message.id),
        closedBy: (authorId) => authorId !== entry.message.authorId,
        shape: "finished",
        closesItself: Option.liftPredicate<ChatWorkShape>("finished", () =>
          reactedToBySomeoneElse(entry),
        ),
      } satisfies Statement,
      () => cited(entry) && saysFinished(entry),
    ),
  );

const isOpenQuestion = (entry: ActedMessage) =>
  isPersonAuthored(entry.message) &&
  hasAnyAct(entry, ASK_ACTS) &&
  !Array.contains(entry.acts, "proposal");

const assentsOnly = ({ acts }: ActedMessage) => {
  const own = Array.filter(acts, (act) => act !== "answer");

  return (
    Array.isNonEmptyReadonlyArray(own) &&
    Array.every(own, (act) => Array.contains(BARE_ASSENT, act))
  );
};

const fulfils = (ask: ActedMessage, reply: ActedMessage) =>
  Array.contains(ask.acts, "request") &&
  isPersonAuthored(reply.message) &&
  asksPerson(ask, reply.message.authorId) &&
  !(assentsOnly(reply) && !saysFinished(reply));

const answeredQuestions = (thread: Thread) =>
  Array.flatMap(thread.acted, (ask, askIndex) =>
    thread.cited(ask) && isOpenQuestion(ask)
      ? Array.filterMap(thread.acted, (answer, index) =>
          Option.liftPredicate(
            {
              index,
              messageIds: Array.make(ask.message.id, answer.message.id),
              closedBy: (authorId) => authorId === ask.message.authorId,
              shape: "answered",
              closesItself: Option.liftPredicate<ChatWorkShape>(
                "fulfilled",
                () =>
                  Option.contains(Array.get(thread.bursts, askIndex), 0) && fulfils(ask, answer),
              ),
            } satisfies Statement,
            () =>
              index > askIndex &&
              thread.cited(answer) &&
              answer.message.authorId !== ask.message.authorId &&
              !(hasAnyAct(answer, NOT_A_STATEMENT) || promisesOrWorks(answer)) &&
              respondsTo(thread, index, askIndex),
          ),
        )
      : [],
  );

const closings = (thread: Thread) => (statement: Statement) => [
  ...Array.filterMap(thread.acted, (entry, index) =>
    Option.liftPredicate(
      {
        messageIds: Array.append(statement.messageIds, entry.message.id),
        endsAt: index,
        shape: statement.shape,
      } satisfies ChatWorkEvidence,
      () =>
        index > statement.index &&
        statement.closedBy(entry.message.authorId) &&
        thread.cited(entry) &&
        acknowledges(entry) &&
        respondsTo(thread, index, statement.index),
    ),
  ),
  ...Option.toArray(
    Option.map(
      statement.closesItself,
      (shape): ChatWorkEvidence => ({
        messageIds: statement.messageIds,
        endsAt: statement.index,
        shape,
      }),
    ),
  ),
];

const reopenedAfter = (acted: ReadonlyArray<ActedMessage>, { endsAt, shape }: ChatWorkEvidence) =>
  Array.some(Array.drop(acted, endsAt + 1), (entry) =>
    hasAnyAct(entry, shape === "fulfilled" ? REOPENS_FULFILLED : REOPENS_DONE),
  );

const newest = (evidence: ReadonlyArray<ChatWorkEvidence>) =>
  Array.last(Array.sort(evidence, byEnd));

const statementsIn = (thread: Thread) => [
  ...finishedStatements(thread),
  ...answeredQuestions(thread),
];

const closingsIn = (thread: Thread) => Array.flatMap(statementsIn(thread), closings(thread));

export const doneStatements = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  statementsIn(threadOf(acted, cited));

export const doneClosings = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  closingsIn(threadOf(acted, cited));

export const standingDone = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  Array.filter(closingsIn(threadOf(acted, cited)), (closing) => !reopenedAfter(acted, closing));

export const doneEvidence = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  newest(Array.filter(standingDone(acted, cited), ({ shape }) => shape !== "fulfilled"));

const finishedSince = (acted: ReadonlyArray<ActedMessage>, { endsAt }: ChatWorkEvidence) =>
  Option.exists(Array.get(acted, endsAt), ({ message }) =>
    Array.some(
      Array.drop(acted, endsAt + 1),
      (entry) => entry.message.authorId === message.authorId && saysFinished(entry),
    ),
  );

export const doingStatements = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  Array.filterMap(acted, (entry, index) =>
    Option.liftPredicate(
      {
        messageIds: Array.make(entry.message.id),
        endsAt: index,
        shape: "doing",
      } satisfies ChatWorkEvidence,
      () => cited(entry) && saysDoing(entry),
    ),
  );

export const doingEvidence = (acted: ReadonlyArray<ActedMessage>, cited: Cited) =>
  newest(Array.filter(doingStatements(acted, cited), (doing) => !finishedSince(acted, doing)));
