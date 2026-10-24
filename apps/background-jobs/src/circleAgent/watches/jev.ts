import type { WatchJevState } from "./state.ts";
import type { WatchJudgement } from "./types.ts";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { jevRetry } from "#circleChat/jev/retry";
import { recordJevCall } from "#circleChat/proactive/spend";
import { WATCH_MATCH_MIN } from "./config.ts";
import { WATCH_JEV_MODEL, WATCH_JEV_QUESTIONS, watchFixtureVerdict } from "./questions.ts";

export const INVALID_WATCH_JEV_ANSWER = "InvalidJevAnswer";

export class WatchJevError extends Schema.TaggedError<WatchJevError>()("WatchJevError", {
  outcome: Schema.Literal("unavailable", "failed"),
  reason: Schema.String,
}) {}

const WatchAnswersSchema = Schema.Struct({
  about: Schema.Struct({ noul: Schema.Number.pipe(Schema.between(0, 1)) }),
});

export interface JudgeWatchConversationOptions {
  readonly organizationId: string;
  readonly state: WatchJevState;
}

export const askJevAboutWatch = Effect.fn("circleAgent.watches.askJev")(function* ({
  organizationId,
  state,
}: JudgeWatchConversationOptions) {
  const typeSafe = yield* TypeSafe;

  const result = yield* typeSafe
    .systemOne({ model: WATCH_JEV_MODEL, state, questions: WATCH_JEV_QUESTIONS })
    .pipe(
      Effect.ensuring(recordJevCall(organizationId)),
      Effect.retry(jevRetry),
      Effect.catchTags({
        TypeSafeRequestError: ({ cause }) =>
          Effect.fail(new WatchJevError({ outcome: "failed", reason: cause._tag })),
        TypeSafeUnavailableError: ({ _tag }) =>
          Effect.fail(new WatchJevError({ outcome: "unavailable", reason: _tag })),
      }),
    );
  const decoded = yield* Schema.decodeUnknown(WatchAnswersSchema)(result.answers).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new WatchJevError({ outcome: "failed", reason: INVALID_WATCH_JEV_ANSWER })),
    ),
  );

  yield* Effect.annotateCurrentSpan({ "circle_agent.watch_jev.about": decoded.about.noul });

  return decoded.about.noul;
});

export const judgeWatchConversation = Effect.fn("circleAgent.watches.judge")(function* (
  options: JudgeWatchConversationOptions,
) {
  const fixture = yield* watchFixtureVerdict;

  return yield* Option.match(fixture, {
    onSome: (verdict) => Effect.succeed<WatchJudgement>({ verdict, jevScore: Option.none() }),
    onNone: () =>
      askJevAboutWatch(options).pipe(
        Effect.map(
          (score): WatchJudgement => ({
            verdict: score >= WATCH_MATCH_MIN ? "match" : "noMatch",
            jevScore: Option.some(score),
          }),
        ),
        Effect.catchTag("WatchJevError", ({ outcome, reason }) =>
          Effect.logWarning("Jev couldn't judge a watch hit, so it stays unmatched", {
            outcome,
            reason,
          }).pipe(Effect.as<WatchJudgement>({ verdict: "unavailable", jevScore: Option.none() })),
        ),
      ),
  });
});
