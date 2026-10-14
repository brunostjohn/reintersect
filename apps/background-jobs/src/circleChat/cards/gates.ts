import type {
  Act,
  ChatMessage,
  LineOutput,
  SettledOutput,
  StatusOutput,
  StatusSet,
  TitleOutput,
} from "@reintersect/chat-structuring/contract";
import type { ActedMessage, SettledAsk } from "@reintersect/chat-structuring/status";
import type { CardState, LineMark, TitleBaseline } from "#circleChat/cards/types";
import {
  cardLineViolations,
  cardTitleViolations,
  LINE_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import {
  askedProposerId,
  settledViolations,
  statusViolations,
} from "@reintersect/chat-structuring/status";
import { Array, Duration, Option } from "effect";
import { RETITLE_AFTER, RETITLE_GROWTH } from "#circleChat/constants";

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
  notInferable: "Only discussing, waiting or agreed statuses can be chosen",
  waitingWithoutPeople:
    "A waiting status needs at least one id in waitingOn, or waitingOnRoom true for a question to the room",
  peopleWithoutWaiting: "waitingOn must be empty unless the status is waiting",
  roomWithoutWaiting: "waitingOnRoom must be false unless the status is waiting",
  unknownEvidence: "evidenceMessageIds lists an id that isn't in the messages",
  evidenceMissesPerson:
    "Each person in waitingOn needs an evidence message that mentions them, or that replies to them with a question or request",
  roomWithoutOpenAsk:
    "waitingOnRoom needs an evidence message that asks the room something nobody else has answered, replied to or reacted to yet",
  noEvidence: "evidenceMessageIds is empty",
  onlyProposer: "The evidence only shows the person who proposed it",
  belowConfidence: "The confidence is too low to call it agreed",
};

const described = (violations: ReadonlyArray<string>) =>
  Array.map(violations, (violation) => TEXT_PROBLEMS[violation] ?? violation);

export const titleProblems = ({ title }: TitleOutput) =>
  Array.map(
    described(cardTitleViolations(title)),
    (problem) => `${problem} (title, at most ${TITLE_MAX_LENGTH} characters)`,
  );

const lineProblem = (problem: string) => `${problem} (line, at most ${LINE_MAX_LENGTH} characters)`;

export const LINE_RESTATES_TITLE = lineProblem(RESTATES_TITLE_PROBLEM);

export const lineProblems =
  (title: string) =>
  ({ line }: LineOutput) =>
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
}

export const statusProblems =
  ({ statusSet, messages }: StatusProblemsOptions) =>
  (output: StatusOutput) =>
    described(statusViolations({ output, statusSet, messages }));

export interface SettledProblemsOptions {
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly ask: SettledAsk;
}

export const settledProblems =
  ({ messages, ask }: SettledProblemsOptions) =>
  (output: SettledOutput) =>
    described(
      settledViolations({
        output,
        messages,
        proposerId: askedProposerId({ ask, output, messages }),
      }),
    );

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
}

const unheardSince = (heardThroughMs: Option.Option<number>) => (message: ActedMessage) =>
  Option.match(heardThroughMs, {
    onNone: () => true,
    onSome: (mark) => Date.parse(message.message.createdAt) > mark,
  });

const isBarePing = ({ message, acts }: ActedMessage) =>
  Array.isNonEmptyReadonlyArray(message.mentions) && Array.every(acts, (act) => act === "other");

const asksSomeone = (acted: ActedMessage) =>
  isBarePing(acted) || Array.some(acted.acts, (act) => Array.contains(STATUS_MODEL_ACTS, act));

export const needsStatusModel = ({ acted, heardThroughMs }: StatusModelGateOptions) =>
  Array.some(Array.filter(acted, unheardSince(heardThroughMs)), asksSomeone);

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
