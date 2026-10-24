import type { JevFailure } from "#circleChat/jev/types";
import type { RunSteerEarlierMessage } from "./questions";
import type { RunSteerMessage, RunSteerTarget } from "./types";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { jevRetry } from "#circleChat/jev/retry";
import { jevCallAllowed, recordJevCall } from "#circleChat/proactive/spend";
import { RUN_STEER_JEV_QUESTIONS, runSteerJevState } from "./questions";
import { RunSteerCheck } from "./types";

export const INVALID_RUN_STEER_ANSWER = "InvalidJevAnswer";

export const RUN_STEER_JEV_CAPPED = "jev_calls";

const Yes = Schema.Struct({ noul: Schema.Number.pipe(Schema.between(0, 1)) });

const RunSteerAnswersSchema = Schema.Struct({ steers: Yes, aside: Yes });

class RunSteerJevError extends Schema.TaggedError<RunSteerJevError>()("RunSteerJevError", {
  reason: Schema.String,
}) {}

const failureOf = (error: JevFailure) =>
  new RunSteerJevError({
    reason: error._tag === "TypeSafeRequestError" ? error.cause._tag : error._tag,
  });

export interface JudgeSteerOptions {
  readonly target: RunSteerTarget;
  readonly brief: string;
  readonly earlier: ReadonlyArray<RunSteerEarlierMessage>;
  readonly message: RunSteerMessage;
  readonly model: string;
}

export const judgeSteer = Effect.fn("circleChat.runSteer.judge")(function* ({
  model,
  ...state
}: JudgeSteerOptions) {
  const typeSafe = yield* TypeSafe;

  const { organizationId } = state.target.circle;
  const allowed = yield* jevCallAllowed(organizationId);

  if (!allowed) {
    return RunSteerCheck.Failed({ message: state.message, reason: RUN_STEER_JEV_CAPPED });
  }

  return yield* typeSafe
    .systemOne({ model, state: runSteerJevState(state), questions: RUN_STEER_JEV_QUESTIONS })
    .pipe(
      Effect.ensuring(recordJevCall(organizationId)),
      Effect.retry(jevRetry),
      Effect.mapError(failureOf),
      Effect.flatMap((result) =>
        Schema.decodeUnknown(RunSteerAnswersSchema)(result.answers).pipe(
          Effect.mapError(() => new RunSteerJevError({ reason: INVALID_RUN_STEER_ANSWER })),
          Effect.tap(({ steers, aside }) =>
            Effect.annotateCurrentSpan({
              "circle_chat.run_steer.steers": steers.noul,
              "circle_chat.run_steer.aside": aside.noul,
            }),
          ),
          Effect.map(({ steers, aside }) =>
            RunSteerCheck.Answered({
              message: state.message,
              answers: { steers: steers.noul, aside: aside.noul },
              model: result.model,
            }),
          ),
        ),
      ),
      Effect.catchTag("RunSteerJevError", ({ reason }) =>
        Effect.logWarning("Jev couldn't judge a message for a run, so it isn't forwarded", {
          runId: state.target.runId,
          messageId: state.message.id,
          reason,
        }).pipe(Effect.as(RunSteerCheck.Failed({ message: state.message, reason }))),
      ),
    );
});
