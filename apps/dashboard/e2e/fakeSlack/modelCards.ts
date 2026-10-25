import type { TranscriptMessage } from "./modelTranscript";
import {
  AGREEMENT,
  DISAGREEMENT,
  isQuestionText,
  normalizedText,
  PROPOSAL,
} from "@reintersect/chat-structuring/acts";
import { Array, Either, Option, pipe, Schema } from "effect";
import {
  allCaptures,
  FAKE_CONFIDENCE,
  type FakeAnswer,
  latestLine,
  plainText,
  textBefore,
  workingTitle,
} from "./modelText";
import { CARD_MARKER, cardTitleOf, transcriptOf } from "./modelTranscript";

const STATUS_ID = /(?<id>\S+) \((?<phase>discussing|waiting|agreed|decided|doing|done|quiet)\)/g;

const StatusId = Schema.Struct({ id: Schema.String, phase: Schema.String });

const ACCEPTED = "The proposal was accepted";

const STATEMENT_MAX_LENGTH = 200;

export const titleAnswer = (prompt: string): FakeAnswer =>
  Either.map(transcriptOf(prompt), (messages) => ({
    title: workingTitle(
      Option.getOrElse(cardTitleOf(prompt), () => Array.headNonEmpty(messages).text),
    ),
  }));

export const lineAnswer = (prompt: string): FakeAnswer =>
  Either.map(transcriptOf(prompt), (messages) => ({
    line: latestLine(Array.lastNonEmpty(messages).text),
    show: true,
  }));

const statusIdFor = (prompt: string, phase: string) =>
  pipe(
    allCaptures(STATUS_ID, StatusId)(textBefore(prompt, CARD_MARKER)),
    Array.findFirst((status) => status.phase === phase),
    Option.map(({ id }) => id),
  );

const openAsk = (messages: ReadonlyArray<TranscriptMessage>) =>
  Option.flatMap(
    Array.findLastIndex(messages, ({ text }) => isQuestionText(text)),
    (index) =>
      pipe(
        Array.get(messages, index),
        Option.flatMap((ask) =>
          pipe(
            ask.replyToId,
            Option.flatMap((parentId) => Array.findFirst(messages, ({ id }) => id === parentId)),
            Option.filter(({ authorId }) => authorId !== ask.authorId),
            Option.map(({ authorId }) => ({ ask, personId: authorId })),
          ),
        ),
        Option.filter(
          ({ personId }) =>
            !Array.some(Array.drop(messages, index + 1), ({ authorId }) => authorId === personId),
        ),
      ),
  );

export const statusAnswer = (prompt: string): FakeAnswer =>
  Either.flatMap(transcriptOf(prompt), (messages) => {
    const waiting = Option.all({
      statusId: statusIdFor(prompt, "waiting"),
      open: openAsk(messages),
    });

    return pipe(
      Option.map(waiting, ({ statusId, open }) => ({
        statusId,
        waitingOn: [open.personId],
        waitingOnRoom: false,
        evidenceMessageIds: [open.ask.id],
        confidence: FAKE_CONFIDENCE,
        relayed: [],
      })),
      Option.orElse(() =>
        Option.map(statusIdFor(prompt, "discussing"), (statusId) => ({
          statusId,
          waitingOn: Array.empty<string>(),
          waitingOnRoom: false,
          evidenceMessageIds: Array.empty<string>(),
          confidence: FAKE_CONFIDENCE,
          relayed: [],
        })),
      ),
      Either.fromOption(() => "no discussing status id in the list of status ids"),
    );
  });

const accepts = ({ text }: TranscriptMessage) => {
  const normalized = normalizedText(text);

  return AGREEMENT.test(normalized) && !DISAGREEMENT.test(normalized) && !isQuestionText(text);
};

const objects = ({ text }: TranscriptMessage) => DISAGREEMENT.test(normalizedText(text));

const proposalFor = (earlier: ReadonlyArray<TranscriptMessage>, acceptance: TranscriptMessage) => {
  const others = Array.filter(earlier, ({ authorId }) => authorId !== acceptance.authorId);

  return pipe(
    Option.flatMap(acceptance.replyToId, (parentId) =>
      Array.findFirst(others, ({ id }) => id === parentId),
    ),
    Option.orElse(() => Array.findLast(others, ({ text }) => PROPOSAL.test(normalizedText(text)))),
    Option.orElse(() => Array.last(others)),
  );
};

const REACTIONS_SUFFIX = / \(reactions: [^)]*\)$/;

const agreementIn = (messages: ReadonlyArray<TranscriptMessage>) =>
  Option.flatMap(Array.findLastIndex(messages, accepts), (index) =>
    Option.flatMap(Array.get(messages, index), (acceptance) =>
      Option.map(proposalFor(Array.take(messages, index), acceptance), (proposal) => ({
        proposal,
        acceptance,
        objections: Array.filter(Array.drop(messages, index + 1), objects),
      })),
    ),
  );

export const settledAnswer = (prompt: string): FakeAnswer =>
  Either.map(transcriptOf(prompt), (messages) => ({
    proposals: Option.match(agreementIn(messages), {
      onNone: () => [],
      onSome: ({ proposal, acceptance, objections }) => [
        {
          proposalId: proposal.id,
          kind: "plan",
          commits: true,
          acceptanceIds: [acceptance.id],
          objectionIds: Array.map(objections, ({ id }) => id),
          statement:
            plainText(proposal.text.replace(REACTIONS_SUFFIX, ""), STATEMENT_MAX_LENGTH) ||
            ACCEPTED,
        },
      ],
    }),
  }));
