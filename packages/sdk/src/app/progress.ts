import type { DecodedAnswer } from "./answers";
import type { ReintersectAppHandlerFailedError } from "./errors";
import type { AnswerInvocationOptions } from "./invocationAnswers";
import type { Placement, ProgressFailure, ProgressRun, ProgressState } from "./progressTypes";
import {
  type Cause,
  Deferred,
  Duration,
  Effect,
  Exit,
  Match,
  Option,
  Ref,
  Sink,
  Stream,
} from "effect";
import { effectWaitUntil } from "#effect/boundary";
import {
  DEFERRED_FAILURE_ANSWER,
  deferralOf,
  deferredReply,
  plainAnswer,
} from "./invocationAnswers";
import { PROGRESS_UPDATE_INTERVAL } from "./progressBatches";
import { respondWith, updateWith } from "./progressClients";
import { checkedAnswer, sendUpdates } from "./progressUpdates";

export const STREAM_ANSWER_BUDGET = Duration.seconds(3);

type AnswerSource = Stream.Stream<unknown, ReintersectAppHandlerFailedError>;

const placementOf = (exit: Exit.Exit<unknown, unknown>): Placement =>
  Exit.match(exit, {
    onFailure: () => "failed",
    onSuccess: (result) => (Option.isSome(deferralOf(result)) ? "deferred" : "answered"),
  });

const logged = (run: ProgressRun, message: string) => (error: unknown) =>
  Effect.logWarning(`${run.options.handler} ${message}`, error).pipe(Effect.as(false));

const respondAndClose = (run: ProgressRun, answer: DecodedAnswer) =>
  respondWith(run, answer).pipe(Effect.zipRight(updateWith(run, answer, true)));

const establish = Effect.fn("ReintersectApp.progressEstablish")(function* (
  run: ProgressRun,
  state: Ref.Ref<ProgressState>,
  value: unknown,
) {
  const { answer, block } = yield* checkedAnswer(run, value);
  const established = {
    visibility: answer.visibility ?? "public",
    blockType: Option.map(block, ({ type }) => type),
  };

  yield* Ref.set(state, {
    established: Option.some(established),
    sent: { ...answer, visibility: established.visibility },
    mode: "answer",
  });
  return answer;
});

const respondFirst = (run: ProgressRun, state: Ref.Ref<ProgressState>, value: unknown) =>
  Effect.flatMap(establish(run, state, value), (answer) =>
    respondWith(run, answer).pipe(
      Effect.as(true),
      Effect.catchAll(logged(run, "couldn't send its first answer")),
    ),
  );

const placeFirst = Effect.fn("ReintersectApp.progressFirst")(function* (
  run: ProgressRun,
  state: Ref.Ref<ProgressState>,
  first: Option.Option<unknown>,
) {
  yield* Deferred.succeed(run.first, first);
  const placement = yield* Deferred.await(run.placement);

  return yield* Option.match(first, {
    onNone: () =>
      Effect.when(
        respondAndClose(run, {}).pipe(Effect.catchAll(logged(run, "couldn't finish its answer"))),
        () => placement === "deferred",
      ).pipe(Effect.as(false)),
    onSome: (value) =>
      Match.value(placement).pipe(
        Match.when("failed", () => Effect.succeed(false)),
        Match.when("deferred", () => respondFirst(run, state, value)),
        Match.when("answered", () =>
          establish(run, state, value).pipe(
            Effect.zipRight(Effect.sleep(PROGRESS_UPDATE_INTERVAL)),
            Effect.as(true),
          ),
        ),
        Match.exhaustive,
      ),
  });
});

const finishWithFailure = (run: ProgressRun, state: Ref.Ref<ProgressState>) =>
  Effect.fn("ReintersectApp.progressFailed")(function* (cause: Cause.Cause<ProgressFailure>) {
    yield* Deferred.failCause(run.first, cause);
    const placement = yield* Deferred.await(run.placement);
    const { established, mode } = yield* Ref.get(state);

    if (placement === "failed" || mode !== "answer") return;
    yield* Effect.logError(
      `${run.options.handler} failed while answering; finishing with a failure`,
      cause,
    );
    yield* Option.match(established, {
      onNone: () =>
        Effect.when(respondAndClose(run, DEFERRED_FAILURE_ANSWER), () => placement === "deferred"),
      onSome: ({ visibility }) => updateWith(run, { ...DEFERRED_FAILURE_ANSWER, visibility }, true),
    }).pipe(Effect.catchAll(logged(run, "couldn't send its failure")));
  });

const progressTask = (run: ProgressRun, source: AnswerSource) =>
  Effect.gen(function* () {
    const state = yield* Ref.make<ProgressState>({
      established: Option.none(),
      sent: {},
      mode: "answer",
    });

    yield* Effect.scoped(
      Effect.gen(function* () {
        const [first, rest] = yield* Stream.peel(source, Sink.head());

        if (yield* placeFirst(run, state, first)) yield* sendUpdates(run, state, rest);
      }),
    ).pipe(Effect.catchAllCause(finishWithFailure(run, state)));
  });

export const answerProgress = Effect.fn("ReintersectApp.answerProgress")(function* (
  options: AnswerInvocationOptions,
  source: AnswerSource,
) {
  const run: ProgressRun = {
    options,
    first: yield* Deferred.make<Option.Option<unknown>, ProgressFailure>(),
    placement: yield* Deferred.make<Placement>(),
  };
  const firstAnswer = Effect.gen(function* () {
    const arrived = yield* Deferred.await(run.first).pipe(
      Effect.timeoutOption(STREAM_ANSWER_BUDGET),
    );

    if (Option.isNone(arrived))
      return deferredReply({ visibility: options.progress, streaming: true });
    const answer = yield* plainAnswer(options, Option.getOrUndefined(arrived.value));

    return { ...answer, streaming: true };
  });

  return yield* effectWaitUntil(options.delivery.waitUntil)(progressTask(run, source)).pipe(
    Effect.zipRight(firstAnswer),
    Effect.onExit((exit) => Deferred.succeed(run.placement, placementOf(exit))),
  );
});
