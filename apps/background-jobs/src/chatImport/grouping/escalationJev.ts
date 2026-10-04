import type { ChatImportProviderLabel } from "@reintersect/chat-import";
import type { DraftCircle, EscalationCandidate } from "@reintersect/chat-import/grouping";
import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { ChannelKindSchema } from "@reintersect/chat-import/grouping";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { choice, noul, TypeSafe } from "@reintersect/effect/services";
import {
  Array,
  Duration,
  Effect,
  HashMap,
  Option,
  RateLimiter,
  Record,
  Schedule,
  Schema,
} from "effect";
import {
  CHAT_IMPORT_GROUPING_JEV_CONCURRENCY,
  CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
} from "#chatImport/grouping/config";

const INVALID_ANSWER = "InvalidJevAnswer";

const JEV_RETRY_LIMIT = 5;

const KIND_QUESTION = choice("What kind of channel is this?", {
  team: "An ongoing space for a team or topic",
  project: "A short-lived project, launch or incident",
  feed: "An automated feed of bot posts, alerts or notifications",
  social: "A social or interest channel",
});

const IMPORTANT_QUESTION = noul(
  "Do the name and purpose clearly describe an important ongoing space for the workspace?",
);

const Probability = Schema.Number.pipe(Schema.between(0, 1));

const choiceAnswer = <C extends string>(choices: Schema.Schema<C>) =>
  Schema.Struct({
    choice: choices,
    probabilities: Schema.Record({ key: Schema.String, value: Probability }),
  });

const jevAnswersSchema = (circleKeys: ReadonlyArray<string>) =>
  Schema.Struct({
    circle: choiceAnswer(Schema.Literal(...circleKeys)),
    kind: choiceAnswer(ChannelKindSchema),
    important: Schema.Struct({ noul: Probability }),
  });

type JevAnswers = Schema.Schema.Type<ReturnType<typeof jevAnswersSchema>>;

const answerOf = (candidate: EscalationCandidate, { circle, kind, important }: JevAnswers) =>
  Option.all({
    circleConfidence: Record.get(circle.probabilities, circle.choice),
    kindConfidence: Record.get(kind.probabilities, kind.choice),
  }).pipe(
    Option.map(({ circleConfidence, kindConfidence }) => ({
      sourceChannelId: candidate.sourceChannelId,
      circleKey: Option.some(circle.choice),
      circleConfidence,
      kind: kind.choice,
      kindConfidence,
      important: important.noul,
    })),
  );

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const failureReason = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" ? error.cause._tag : error._tag;

const jevBackoff = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("5 seconds")),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(JEV_RETRY_LIMIT)),
  Schedule.whileInput(isRetryableTypeSafeError),
);

const jevRetry = Schedule.identity<JevFailure>().pipe(
  Schedule.intersect(jevBackoff),
  Schedule.modifyDelay(([error], delay) =>
    Option.match(retryAfterMs(error), {
      onNone: () => delay,
      onSome: (millis) => Duration.max(delay, Duration.millis(millis)),
    }),
  ),
);

export interface ClassifyWithJevOptions {
  readonly providerLabel: ChatImportProviderLabel;
  readonly workspaceName: string;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly candidates: ReadonlyArray<EscalationCandidate>;
  readonly model: string;
}

export const classifyWithJev = Effect.fn("chatImport.grouping.escalation.jev")(function* ({
  providerLabel,
  workspaceName,
  circles,
  candidates,
  model,
}: ClassifyWithJevOptions) {
  const typeSafe = yield* TypeSafe;

  const limitRate = yield* RateLimiter.make({
    limit: CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
    interval: "1 second",
    algorithm: "fixed-window",
  });
  const answersSchema = jevAnswersSchema(Array.map(circles, (circle) => circle.key));
  const circleNames = HashMap.fromIterable(
    Array.map(circles, (circle) => [circle.key, circle.name] as const),
  );
  const circleQuestion = choice(
    `Which of these circles fits this ${providerLabel} channel best?`,
    Record.fromEntries(
      Array.map(
        circles,
        (circle) => [circle.key, `${circle.name}: ${circle.description}`] as const,
      ),
    ),
  );

  const outcomes = yield* Effect.forEach(
    candidates,
    (candidate) =>
      limitRate(
        typeSafe.systemOne({
          model,
          state: {
            workspace: workspaceName,
            channel: {
              name: candidate.name,
              topic: candidate.topic,
              purpose: candidate.purpose,
              members: candidate.memberCount,
            },
            likelyCircles: Array.filterMap(candidate.candidateCircleKeys, (key) =>
              HashMap.get(circleNames, key),
            ),
          },
          questions: {
            circle: circleQuestion,
            kind: KIND_QUESTION,
            important: IMPORTANT_QUESTION,
          },
        }),
      ).pipe(
        Effect.retry(jevRetry),
        Effect.mapError(failureReason),
        Effect.flatMap((result) =>
          Option.match(
            Option.flatMap(Schema.decodeUnknownOption(answersSchema)(result.answers), (decoded) =>
              answerOf(candidate, decoded),
            ),
            {
              onNone: () => Effect.fail(INVALID_ANSWER),
              onSome: Effect.succeed,
            },
          ),
        ),
        Effect.mapError((reason) => ({ candidate, reason })),
        Effect.either,
      ),
    { concurrency: CHAT_IMPORT_GROUPING_JEV_CONCURRENCY },
  );
  const [failures, answers] = Array.separate(outcomes);

  yield* Effect.annotateCurrentSpan({
    "slack_grouping.escalation.jev_requests": candidates.length,
    "slack_grouping.escalation.jev_failed": failures.length,
  });
  yield* Effect.when(
    Effect.logWarning("Jev could not place some Slack channels, using the LLM fallback", {
      channels: failures.length,
      reasons: Array.join(Array.dedupe(Array.map(failures, (failure) => failure.reason)), ","),
    }),
    () => Array.isNonEmptyReadonlyArray(failures),
  );

  return { answers, fallbacks: Array.map(failures, (failure) => failure.candidate) };
}, Effect.scoped);
