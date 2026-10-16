import type { DecodedAnswer } from "./answers";
import type { ReintersectAppHandlerFailedError } from "./errors";
import type {
  CheckedAnswer,
  Established,
  PendingAnswer,
  ProgressRun,
  ProgressState,
} from "./progressTypes";
import { Effect, Match, Option, Ref, Stream } from "effect";
import { answerBlockOrFail } from "./answers";
import { ReintersectAppProgressMismatchError } from "./errors";
import { appBlock, decodeAnswer } from "./invocationAnswers";
import { sendBatches } from "./progressBatches";
import { isClosed, isRateLimited, updateWith } from "./progressClients";

export const checkedAnswer = Effect.fn("ReintersectApp.progressAnswer")(function* (
  run: ProgressRun,
  value: unknown,
) {
  const answer = yield* decodeAnswer(value, run.options.handler);
  const block = yield* Effect.transposeMapOption(Option.fromNullable(answer.block), (raw) =>
    Effect.tap(answerBlockOrFail(raw), appBlock(run.options.delivery)),
  );

  return { answer, block } satisfies CheckedAnswer;
});

const mismatch = (run: ProgressRun, field: "visibility" | "block", message: string) =>
  Effect.die(
    new ReintersectAppProgressMismatchError({
      message: `${run.options.handler} ${message}`,
      handler: run.options.handler,
      field,
    }),
  );

const checkedUpdate = Effect.fn("ReintersectApp.progressUpdate")(function* (
  run: ProgressRun,
  established: Established,
  value: unknown,
) {
  const { answer, block } = yield* checkedAnswer(run, value);
  const visibility = answer.visibility ?? established.visibility;

  if (visibility !== established.visibility)
    return yield* mismatch(
      run,
      "visibility",
      `answered ${visibility} after a ${established.visibility} first answer; the first answer fixes the visibility.`,
    );
  if (Option.isSome(block) && !Option.contains(established.blockType, block.value.type))
    return yield* mismatch(
      run,
      "block",
      `answered with a ${block.value.type} block; later answers must keep the first answer's block.`,
    );
  return { answer: { ...answer, visibility }, block } satisfies CheckedAnswer;
});

const blockOnly = (answer: DecodedAnswer) =>
  Option.map(
    Option.fromNullable(answer.block),
    (block): DecodedAnswer => ({ visibility: answer.visibility, block }),
  );

const stopped = (run: ProgressRun, state: Ref.Ref<ProgressState>, message: string) =>
  Effect.fn("ReintersectApp.progressStopped")(function* (error: unknown) {
    yield* Effect.logWarning(`${run.options.handler} ${message}`, error);
    yield* Ref.update(state, (current) => ({ ...current, mode: "closed" as const }));
    return false;
  });

interface SendOptions {
  readonly run: ProgressRun;
  readonly state: Ref.Ref<ProgressState>;
  readonly answer: DecodedAnswer;
  readonly final: boolean;
}

const skipped = (run: ProgressRun, final: boolean) => (error: unknown) =>
  Effect.logWarning(`${run.options.handler} skipped a progress update`, error).pipe(
    Effect.as(!final),
  );

const sendBlock = ({ answer, final, run, state }: SendOptions) =>
  Option.match(blockOnly(answer), {
    onNone: () => Effect.succeed(!final),
    onSome: (update) =>
      updateWith(run, update, final).pipe(
        Effect.as(!final),
        Effect.catchAll((error) =>
          isRateLimited(error)
            ? skipped(run, final)(error)
            : stopped(run, state, "stopped updating its block")(error),
        ),
      ),
  });

const sendText = (options: SendOptions) =>
  updateWith(options.run, options.answer, options.final).pipe(
    Effect.as(!options.final),
    Effect.catchAll((error) =>
      Match.value(error).pipe(
        Match.when(isClosed, () =>
          Ref.update(options.state, (current) => ({ ...current, mode: "blocks" as const })).pipe(
            Effect.zipRight(sendBlock(options)),
          ),
        ),
        Match.when(isRateLimited, skipped(options.run, options.final)),
        Match.orElse(stopped(options.run, options.state, "stopped sending progress")),
      ),
    ),
  );

const sendPending = (run: ProgressRun, state: Ref.Ref<ProgressState>, pending: PendingAnswer) =>
  Effect.gen(function* () {
    const { mode, sent } = yield* Ref.get(state);
    const answer = Option.match(pending.latest, {
      onNone: () => sent,
      onSome: (checked) => checked.answer,
    });
    const options = { run, state, answer, final: pending.final };

    yield* Ref.update(state, (current) => ({ ...current, sent: answer }));
    return yield* Match.value(mode).pipe(
      Match.when("answer", () => sendText(options)),
      Match.when("blocks", () => sendBlock(options)),
      Match.when("closed", () => Effect.succeed(false)),
      Match.exhaustive,
    );
  });

export const sendUpdates = (
  run: ProgressRun,
  state: Ref.Ref<ProgressState>,
  rest: Stream.Stream<unknown, ReintersectAppHandlerFailedError>,
) =>
  Effect.gen(function* () {
    const { established } = yield* Ref.get(state);

    yield* sendBatches({
      answers: Stream.mapEffect(rest, (value) =>
        Option.match(established, {
          onNone: () => checkedAnswer(run, value),
          onSome: (first) => checkedUpdate(run, first, value),
        }),
      ),
      send: (pending) => sendPending(run, state, pending),
    });
  });
