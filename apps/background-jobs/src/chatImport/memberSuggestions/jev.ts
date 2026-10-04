import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type { JevNoulKind } from "#chatImport/memberSuggestions/jevQuestions";
import type { MatchRequest } from "#chatImport/memberSuggestions/types";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Record, Schedule, Schema } from "effect";
import {
  JEV_NOUL_KINDS,
  jevMatchConfidence,
  jevNoMatchConfidence,
  jevQuestionKey,
  matchQuestions,
  NO_MATCH_OPTION,
} from "#chatImport/memberSuggestions/jevQuestions";
import { candidateLabel, requestView } from "#chatImport/memberSuggestions/views";

const JEV_RETRY_LIMIT = 4;

const INVALID_ANSWER = "InvalidJevAnswer";

const Probability = Schema.Number.pipe(Schema.between(0, 1));

const NoulAnswerSchema = Schema.Struct({ noul: Probability });

const matchAnswerSchema = (labels: ReadonlyArray<string>) =>
  Schema.Struct({
    match: Schema.Struct({
      choice: Schema.Literal(NO_MATCH_OPTION, ...labels),
      probabilities: Schema.Record({ key: Schema.String, value: Probability }),
    }),
  });

const noulAnswersSchema = (labels: ReadonlyArray<string>) =>
  Schema.Struct(
    Record.fromEntries(
      Array.flatMap(labels, (label) =>
        Array.map(
          JEV_NOUL_KINDS,
          (kind) => [jevQuestionKey(kind, label), NoulAnswerSchema] as const,
        ),
      ),
    ),
  );

const jevRetry = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(JEV_RETRY_LIMIT)),
  Schedule.whileInput(isRetryableTypeSafeError),
);

const failureReason = (error: TypeSafeRequestError | TypeSafeUnavailableError) =>
  error._tag === "TypeSafeRequestError" ? error.cause._tag : error._tag;

export class ChatImportMatchJevError extends Schema.TaggedError<ChatImportMatchJevError>()(
  "ChatImportMatchJevError",
  { memberId: Schema.String, reason: Schema.String },
) {}

interface JevAnswers {
  readonly match: {
    readonly choice: string;
    readonly probabilities: { readonly [option: string]: number };
  };
  readonly nouls: { readonly [question: string]: { readonly noul: number } };
}

const UNANSWERED_NOUL = {
  same: 0,
  firstNameOnly: 1,
  pointsElsewhere: 1,
} satisfies { readonly [Kind in JevNoulKind]: number };

const probabilityOf = (answers: JevAnswers, option: string) =>
  Option.getOrElse(Record.get(answers.match.probabilities, option), () => 0);

const signalsFor = (answers: JevAnswers, label: string) =>
  Record.map(UNANSWERED_NOUL, (unanswered, kind) =>
    pipe(
      Record.get(answers.nouls, jevQuestionKey(kind, label)),
      Option.map((answer) => answer.noul),
      Option.getOrElse(() => unanswered),
    ),
  );

const decide = (request: MatchRequest, answers: JevAnswers) => {
  const { memberId } = request.member;
  const labels = Array.map(request.candidates, (_candidate, index) => candidateLabel(index));
  const chosen = Option.flatMap(
    Array.findFirstIndex(labels, (label) => label === answers.match.choice),
    (index) => Array.get(request.candidates, index),
  );

  return Option.match(chosen, {
    onNone: () => ({
      decision: {
        memberId,
        personId: null,
        confidence: jevNoMatchConfidence(probabilityOf(answers, NO_MATCH_OPTION)),
      },
      signals: null,
    }),
    onSome: (candidate) => {
      const label = answers.match.choice;
      const signals = {
        choice: probabilityOf(answers, label),
        ...signalsFor(answers, label),
        otherSame: Array.reduce(
          Array.filter(labels, (other) => other !== label),
          0,
          (highest, other) => Math.max(highest, signalsFor(answers, other).same),
        ),
      };

      return {
        decision: {
          memberId,
          personId: candidate.person.personId,
          confidence: jevMatchConfidence(signals),
        },
        signals,
      };
    },
  });
};

export interface ClassifyMatchWithJevOptions {
  readonly request: MatchRequest;
  readonly model: string;
}

export const classifyMatchWithJev = Effect.fn("chatImport.memberSuggestions.jev")(function* ({
  request,
  model,
}: ClassifyMatchWithJevOptions) {
  const typeSafe = yield* TypeSafe;

  const { memberId } = request.member;
  const labels = Array.map(request.candidates, (_candidate, index) => candidateLabel(index));
  const result = yield* typeSafe
    .systemOne({ model, state: requestView(request), questions: matchQuestions(labels) })
    .pipe(
      Effect.retry(jevRetry),
      Effect.mapError(
        (error) => new ChatImportMatchJevError({ memberId, reason: failureReason(error) }),
      ),
    );
  const answers = yield* Effect.all({
    match: Schema.decodeUnknown(matchAnswerSchema(labels))(result.answers),
    nouls: Schema.decodeUnknown(noulAnswersSchema(labels))(result.answers),
  }).pipe(Effect.mapError(() => new ChatImportMatchJevError({ memberId, reason: INVALID_ANSWER })));
  const { decision, signals } = decide(request, {
    match: answers.match.match,
    nouls: answers.nouls,
  });

  yield* Effect.annotateCurrentSpan({
    "chat_import.member_match.candidates": request.candidates.length,
    "chat_import.member_match.picked": decision.personId !== null,
    "chat_import.member_match.confidence": decision.confidence,
  });

  return { decision, signals, inputTokens: result.usage.input_tokens };
});
