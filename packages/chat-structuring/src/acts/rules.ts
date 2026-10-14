import type { Act, ActResult, ChatMessage } from "#contract/index";
import { Array, Option, pipe } from "effect";
import { ActSchema, modelText } from "#contract/index";
import {
  ACKNOWLEDGEMENT,
  AGREEMENT,
  AGREEMENT_EMOJI,
  AGREEMENT_SEEKING,
  ANSWER_OPENER,
  COMMITMENT,
  COMPLETION,
  COMPLETION_EMOJI,
  DISAGREEMENT,
  GREETING,
  GROUP_QUESTION,
  INFORMAL_COMMITMENT,
  INTERROGATIVE,
  LAUGHTER,
  LAUGHTER_EMOJI,
  PROPOSAL,
  QUESTION_MARK,
  QUESTION_OPENER,
  REQUEST,
  ROOM_CUE,
  SMALLTALK_TOPIC,
  STATUS_UPDATE,
} from "./lexicon.ts";
import { isGifOnly, isReactionOnly, isSecondPerson, normalizedText, wordsOf } from "./text.ts";

const OPENER_MIN_WORDS = 3;

const REACTION_CONFIDENCE = 0.9;

const LEXICAL_CONFIDENCE = 0.75;

const FALLBACK_CONFIDENCE = 0.3;

const WORK_ACTS: ReadonlyArray<Act> = [
  "request",
  "proposal",
  "commitment",
  "completion",
  "status_update",
  "disagreement",
];

export interface TagActsOptions {
  readonly message: ChatMessage;
  readonly context: ReadonlyArray<ChatMessage>;
}

export const isQuestionText = (text: string) => {
  const normalized = normalizedText(text);
  const marked = QUESTION_MARK.test(normalized) && INTERROGATIVE.test(normalized);
  const opened =
    QUESTION_OPENER.test(normalized) &&
    !COMMITMENT.test(normalized) &&
    wordsOf(text).length >= OPENER_MIN_WORDS;

  return marked || opened;
};

export const hasRoomCue = (text: string) => ROOM_CUE.test(normalizedText(text));

export const isGroupQuestion = (text: string) => GROUP_QUESTION.test(normalizedText(text));

const reactionActs = (text: string): ReadonlyArray<Act> => {
  if (text.trim() === "" || LAUGHTER_EMOJI.test(text)) return ["smalltalk"];

  return [
    ...(AGREEMENT_EMOJI.test(text) ? (["agreement"] as const) : []),
    "acknowledgement",
    ...(COMPLETION_EMOJI.test(text) ? (["completion"] as const) : []),
  ];
};

const SENTENCE_BREAK = /(?<=[.!?;])\s+/;

const LEAD_IN = /^[^,?]+,\s*/;

export const readsAsCommitment = (text: string) =>
  Array.some(
    normalizedText(text).split(SENTENCE_BREAK),
    (clause) =>
      !QUESTION_MARK.test(clause) &&
      (COMMITMENT.test(clause) || INFORMAL_COMMITMENT.test(clause.trim())),
  );

const askingClauses = (normalized: string) =>
  Array.filterMap(normalized.split(SENTENCE_BREAK), (sentence) =>
    Option.liftPredicate(sentence.replace(LEAD_IN, ""), () => QUESTION_MARK.test(sentence)),
  );

const lexicalActs = (text: string) => {
  const normalized = normalizedText(text);
  const question = isQuestionText(text);
  const seeksAgreement =
    AGREEMENT_SEEKING.test(normalized) ||
    (question &&
      Array.some(askingClauses(normalized), (clause) => AGREEMENT.test(clause)) &&
      !REQUEST.test(normalized));
  const checks: ReadonlyArray<readonly [Act, boolean]> = [
    ["question", question],
    ["request", REQUEST.test(normalized)],
    ["proposal", PROPOSAL.test(normalized) || seeksAgreement],
    ["agreement", AGREEMENT.test(normalized) && !seeksAgreement],
    ["disagreement", DISAGREEMENT.test(normalized)],
    ["acknowledgement", ACKNOWLEDGEMENT.test(normalized)],
    ["commitment", COMMITMENT.test(normalized)],
    ["completion", !question && COMPLETION.test(normalized)],
    ["status_update", !question && STATUS_UPDATE.test(normalized)],
  ];
  const matched = Array.filterMap(checks, ([act, hit]) => Option.liftPredicate(act, () => hit));
  const working = Array.some(matched, (act) => Array.contains(WORK_ACTS, act));
  const chatty =
    GREETING.test(normalized) ||
    LAUGHTER.test(normalized) ||
    (SMALLTALK_TOPIC.test(normalized) && !working);

  return chatty ? [...matched, "smalltalk" as const] : matched;
};

const replyTargetOf = ({ message, context }: TagActsOptions) =>
  pipe(
    Option.fromNullable(message.replyToId),
    Option.flatMap((id) => Array.findLast(context, (candidate) => candidate.id === id)),
  );

const previousOf = ({ message, context }: TagActsOptions) =>
  Option.filter(Array.last(context), ({ authorId }) => authorId !== message.authorId);

const answers = (options: TagActsOptions) => {
  const asked = (candidate: ChatMessage) =>
    candidate.authorId !== options.message.authorId && isQuestionText(modelText(candidate));

  return (
    Option.exists(replyTargetOf(options), asked) ||
    Option.exists(
      previousOf(options),
      (previous) =>
        asked(previous) &&
        (previous.mentions.length === 0 ||
          Array.contains(previous.mentions, options.message.authorId)),
    )
  );
};

export const addresseesOf = (options: TagActsOptions) => {
  const { message } = options;
  const text = modelText(message);
  const replyTarget = replyTargetOf(options);
  const secondPerson =
    isQuestionText(text) &&
    isSecondPerson(text) &&
    !hasRoomCue(text) &&
    message.mentions.length === 0 &&
    Option.isNone(replyTarget);
  const previousPerson = Option.filter(
    previousOf(options),
    ({ authorKind }) => authorKind === "member",
  );

  return pipe(
    [
      ...message.mentions,
      ...Option.toArray(Option.map(replyTarget, ({ authorId }) => authorId)),
      ...(secondPerson
        ? Option.toArray(Option.map(previousPerson, ({ authorId }) => authorId))
        : []),
    ],
    Array.filter((id) => id !== message.authorId),
    Array.dedupe,
  );
};

const ordered = (acts: ReadonlyArray<Act>) =>
  Array.filter(ActSchema.literals, (act) => Array.contains(acts, act));

const confidenceOf = (reaction: boolean, found: ReadonlyArray<Act>) => {
  if (reaction) return REACTION_CONFIDENCE;

  return found.length === 0 ? FALLBACK_CONFIDENCE : LEXICAL_CONFIDENCE;
};

const answersBack = (options: TagActsOptions, found: ReadonlyArray<Act>) =>
  Array.contains(found, "question") &&
  ANSWER_OPENER.test(normalizedText(modelText(options.message))) &&
  answers(options);

export const tagActs = (options: TagActsOptions) => {
  const { message } = options;
  const reaction = isReactionOnly(message);
  const found = reaction
    ? reactionActs(isGifOnly(message) ? "" : message.text)
    : lexicalActs(modelText(message));
  const back = !reaction && answersBack(options, found);
  const lexical = back ? Array.filter(found, (act) => act !== "question") : found;
  const answered = back || (!(reaction || Array.contains(found, "question")) && answers(options));
  const withAnswer = answered ? [...lexical, "answer" as const] : lexical;
  const acts = Array.match(ordered(withAnswer), {
    onEmpty: () => Array.make<[Act]>("other"),
    onNonEmpty: (nonEmpty) => nonEmpty,
  });

  return {
    messageId: message.id,
    acts,
    addressedTo: addresseesOf(options),
    confidence: confidenceOf(reaction, withAnswer),
  };
};

export const hasAct = (result: Pick<ActResult, "acts">, act: Act) =>
  Array.contains(result.acts, act);
