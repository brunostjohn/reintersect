import type {
  Act,
  ChatMessage,
  LineOutput,
  SettledOutput,
  StatusOutput,
  StatusSet,
  TitleOutput,
} from "@reintersect/chat-structuring/contract";
import type { ActedMessage, TimedReaction } from "@reintersect/chat-structuring/status";
import type { CardState, LineMark, TitleBaseline } from "#circleChat/cards/types";
import {
  cardLineViolations,
  cardTitleViolations,
  LINE_MAX_LENGTH,
  SETTLED_PROPOSALS_MAX,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import {
  acknowledgesWork,
  isAcknowledgingReaction,
  isPersonAuthored,
  saysDoing,
  saysFinished,
  settledViolations,
  settlesWork,
  statusViolations,
} from "@reintersect/chat-structuring/status";
import { Array, Duration, Option } from "effect";
import { CARD_MESSAGE_WINDOW, RETITLE_AFTER, RETITLE_GROWTH } from "#circleChat/constants";

const RESTATES_TITLE_PROBLEM =
  "It repeats the title; say what the title doesn't: where it stands, who or what it waits on, or what's next";

const TEXT_PROBLEMS: Readonly<Record<string, string>> = {
  restatesTitle: RESTATES_TITLE_PROBLEM,
  empty: "It is empty",
  tooLong: "It is too long",
  multiline: "It spans more than one line",
  trailingPeriod: "It ends with a period",
  titleCase: "It is in title case; use sentence case",
  dash: "It contains a dash",
  quoted: "It is wrapped in quotes",
  unknownStatus: "statusId isn't one of the listed ids",
  notInferable:
    "Decided and quiet statuses can't be chosen: a Decision sets decided and time sets quiet",
  waitingWithoutPeople:
    "A waiting status needs at least one id in waitingOn, or waitingOnRoom true for a question to the room",
  peopleWithoutWaiting: "waitingOn must be empty unless the status is waiting",
  roomWithoutWaiting: "waitingOnRoom must be false unless the status is waiting",
  unknownEvidence: "evidenceMessageIds lists an id that isn't in the messages",
  evidenceMissesPerson:
    "Each person in waitingOn needs an evidence message that mentions them, or that replies to them with a question or request",
  roomWithoutOpenAsk:
    "waitingOnRoom needs an evidence message that asks the room something nobody else has answered, replied to or reacted to yet",
  doneWithoutFinish:
    "done needs an evidence message from the person who did the work, or Reintersect's own answer, saying it's finished (fixed, shipped, merged, live, sorted), or else the question and someone else's answer to it",
  doneWithoutAck:
    "done needs a later evidence message from someone other than whoever said it's finished that acknowledges it (thanks, nice, got it, 🙌), or for an answered question a later message from the person who asked closing it. Without one it isn't done yet: choose where it stands",
  doneReopened:
    "A question or proposal came after the acknowledgement, so it isn't done: choose where it stands now",
  doingWithoutWork:
    "doing needs an evidence message where a person says they're doing the work now (working on it, fixing it, on it, PR up). A promise to do it later isn't doing",
  doingFinished:
    "The person said it was finished after that message: choose done if someone else acknowledged it, otherwise where it stands",
  unknownMessage:
    "A proposalId, acceptanceIds or objectionIds entry isn't a message id from the transcript",
  tooManyProposals: `List at most ${SETTLED_PROPOSALS_MAX} proposals: the ones that matter for where the conversation stands, always including the newest one anyone responded to`,
  duplicateProposal: "A message is listed as a proposal more than once; list each proposal once",
  notAfterProposal:
    "acceptanceIds and objectionIds list only messages that come after their proposal",
  emptyStatement: "Every proposal needs a statement",
};

const REQUEST_CLOSE_PROBLEMS: Readonly<Record<string, string>> = {
  ...TEXT_PROBLEMS,
  doneWithoutFinish:
    "done needs an evidence message from the person who did the work, or Reintersect's own answer, saying it's finished (fixed, shipped, merged, live, sorted), or else the question or request and someone else's answer to it",
  doneWithoutAck:
    "done needs a later evidence message from someone other than whoever said it's finished that acknowledges it (thanks, nice, got it, 🙌), for an answered question a later message from the person who asked closing it, or for a request that opened the conversation the reply from the person it asked saying they did it. Without one it isn't done yet: choose where it stands",
  doneReopened:
    "A question or proposal came after the acknowledgement or the reply, so it isn't done: choose where it stands now",
};

const describedWith =
  (problems: Readonly<Record<string, string>>) => (violations: ReadonlyArray<string>) =>
    Array.map(violations, (violation) => problems[violation] ?? violation);

const described = describedWith(TEXT_PROBLEMS);

export const titleProblems = ({ title }: TitleOutput) =>
  Array.map(
    described(cardTitleViolations(title)),
    (problem) => `${problem} (title, at most ${TITLE_MAX_LENGTH} characters)`,
  );

const lineProblem = (problem: string) => `${problem} (line, at most ${LINE_MAX_LENGTH} characters)`;

export const LINE_RESTATES_TITLE = lineProblem(RESTATES_TITLE_PROBLEM);

export const lineProblems =
  (title: string) =>
  ({ line }: Pick<LineOutput, "line">) =>
    Array.map(described(cardLineViolations(line, title)), lineProblem);

export const LINE_RETRY_MIN_WORDS = 5;

export const LINE_RETRY_MIN_CHARACTERS = 24;

export const isShortLine = (line: string) => {
  const trimmed = line.trim();

  return (
    Array.fromIterable(trimmed).length < LINE_RETRY_MIN_CHARACTERS ||
    Array.filter(trimmed.split(/\s+/), (word) => word !== "").length < LINE_RETRY_MIN_WORDS
  );
};

export interface StatusProblemsOptions {
  readonly statusSet: StatusSet;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly closesRequest?: boolean;
}

export const statusProblems =
  ({ statusSet, messages, closesRequest = false }: StatusProblemsOptions) =>
  (output: StatusOutput) =>
    describedWith(closesRequest ? REQUEST_CLOSE_PROBLEMS : TEXT_PROBLEMS)(
      statusViolations({ output, statusSet, messages, closesRequest }),
    );

export const settledProblems = (messages: ReadonlyArray<ChatMessage>) => (output: SettledOutput) =>
  described(settledViolations({ output, messages }));

export interface RetitleOptions {
  readonly state: Pick<CardState, "titleSource" | "titleText">;
  readonly messageCount: number;
  readonly baseline: Option.Option<TitleBaseline>;
  readonly nowMs: number;
}

export const shouldRetitle = ({ state, messageCount, baseline, nowMs }: RetitleOptions) => {
  if (state.titleSource === "person") return false;
  if (state.titleText.trim() === "") return true;

  return Option.match(baseline, {
    onNone: () => true,
    onSome: (since) =>
      messageCount >= since.messageCount * RETITLE_GROWTH &&
      nowMs - since.atMs >= Duration.toMillis(RETITLE_AFTER),
  });
};

const STATUS_MODEL_ACTS: ReadonlyArray<Act> = ["question", "request"];

export interface StatusModelGateOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly heardThroughMs: Option.Option<number>;
  readonly reactions?: ReadonlyArray<TimedReaction>;
}

const unheardAt = (heardThroughMs: Option.Option<number>) => (atMs: number) =>
  Option.match(heardThroughMs, {
    onNone: () => true,
    onSome: (mark) => atMs > mark,
  });

const isBarePing = ({ message, acts }: ActedMessage) =>
  Array.isNonEmptyReadonlyArray(message.mentions) && Array.every(acts, (act) => act === "other");

const asksSomeone = (acted: ActedMessage) =>
  isBarePing(acted) || Array.some(acted.acts, (act) => Array.contains(STATUS_MODEL_ACTS, act));

const cuesStatus = (acted: ReadonlyArray<ActedMessage>) => (entry: ActedMessage, index: number) =>
  asksSomeone(entry) ||
  (isPersonAuthored(entry.message) && saysFinished(entry)) ||
  saysDoing(entry) ||
  acknowledgesWork(acted, index);

const reactsToWork =
  (acted: ReadonlyArray<ActedMessage>) =>
  ({ messageId, emoji, actorId }: TimedReaction) =>
    isAcknowledgingReaction(emoji) &&
    Array.some(
      acted,
      (entry) =>
        entry.message.id === messageId && entry.message.authorId !== actorId && settlesWork(entry),
    );

export const needsStatusModel = ({
  acted,
  heardThroughMs,
  reactions = [],
}: StatusModelGateOptions) => {
  const unheard = unheardAt(heardThroughMs);
  const cues = cuesStatus(acted);
  const reacts = reactsToWork(acted);

  return (
    Array.some(
      acted,
      (entry, index) => unheard(Date.parse(entry.message.createdAt)) && cues(entry, index),
    ) || Array.some(reactions, (reaction) => unheard(reaction.atMs) && reacts(reaction))
  );
};

export interface WaitedOnRepliesOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly heardThroughMs: Option.Option<number>;
  readonly waitingOn: ReadonlyArray<string>;
  readonly messageCount: number;
}

const holdsOpening = (acted: ReadonlyArray<ActedMessage>, messageCount: number) =>
  acted.length >= messageCount && acted.length < CARD_MESSAGE_WINDOW;

export const waitedOnReplies = ({
  acted,
  heardThroughMs,
  waitingOn,
  messageCount,
}: WaitedOnRepliesOptions) => {
  const unheard = unheardAt(heardThroughMs);

  return Option.filter(
    Option.liftPredicate(
      Array.filterMap(acted, ({ message }) =>
        Option.liftPredicate(
          message.id,
          () =>
            unheard(Date.parse(message.createdAt)) &&
            isPersonAuthored(message) &&
            Array.contains(waitingOn, message.authorId),
        ),
      ),
      Array.isNonEmptyReadonlyArray,
    ),
    () => holdsOpening(acted, messageCount),
  );
};

export interface LineDueOptions {
  readonly lastLine: Option.Option<LineMark>;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly phaseChangedAtMs: number;
}

export const isLineDue = ({ lastLine, messages, phaseChangedAtMs }: LineDueOptions) =>
  Option.match(lastLine, {
    onNone: () => true,
    onSome: ({ heardThroughMs, atMs }) =>
      Date.parse(Array.lastNonEmpty(messages).createdAt) > heardThroughMs ||
      phaseChangedAtMs > atMs,
  });
