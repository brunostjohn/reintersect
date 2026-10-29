import type { ModelMessage } from "ai";
import type { StoryModelRoute } from "#stories/model/routes";
import type {
  RunStoryTaskOptions,
  StoryCall,
  StoryRouteOutcome,
  StoryTaskResult,
} from "#stories/task/types";
import { Duration, Effect, Either, Match, Option } from "effect";
import { addCostUsd } from "#stories/model/cost";
import { loadStoryTaskRoute, storyFallbackRoute, storyRouteModel } from "#stories/model/routes";
import { callStoryModel } from "#stories/task/call";
import { StoryTaskFailedError } from "#stories/task/errors";
import {
  callRecord,
  failedOutcome,
  judgeReply,
  repairedOutcome,
  STORY_REPAIR_PROMPT_VERSION,
} from "#stories/task/judge";
import { recordStoryTaskCall } from "#stories/task/log";

interface CallAndRecordOptions<A, I> {
  readonly options: RunStoryTaskOptions<A, I>;
  readonly route: StoryModelRoute;
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly promptVersion: string;
  readonly problems: (value: A) => ReadonlyArray<string>;
}

const callAndRecord = Effect.fn("stories.task.call")(function* <A, I>({
  options,
  route,
  messages,
  promptVersion,
  problems: check,
}: CallAndRecordOptions<A, I>) {
  const { instructions } = options.prompt;
  const [elapsed, reply] = yield* Effect.timed(
    callStoryModel({
      route,
      schema: options.schema,
      instructions,
      messages,
      telemetry: { task: options.task, promptVersion, privacy: options.privacy },
    }).pipe(Effect.either),
  );
  const call = Either.match(reply, {
    onLeft: (error): StoryCall<A> => ({ _tag: "Failed", error }),
    onRight: (answer) => judgeReply(answer, check),
  });
  const { outcome, output, problems, costUsd } = callRecord(call);

  yield* recordStoryTaskCall({
    privacy: options.privacy,
    row: {
      organizationId: options.organizationId,
      storyId: options.storyId ?? null,
      task: options.task,
      model: storyRouteModel(route),
      promptVersion,
      input: Option.some({ instructions, messages }),
      output,
      outcome,
      problems,
      costUsd: Option.getOrNull(costUsd),
      latencyMs: Duration.toMillis(elapsed),
    },
  });

  return call;
});

const firstAnswerProblems = <A, I>({ problems, repairOnly }: RunStoryTaskOptions<A, I>) =>
  Option.match(Option.fromNullable(repairOnly), {
    onNone: () => problems,
    onSome: (notes) => (value: A) => [...problems(value), ...notes(value)],
  });

interface AttemptRouteOptions<A, I> {
  readonly options: RunStoryTaskOptions<A, I>;
  readonly route: StoryModelRoute;
}

const attemptRoute = Effect.fn("stories.task.attemptRoute")(function* <A, I>({
  options,
  route,
}: AttemptRouteOptions<A, I>) {
  const model = storyRouteModel(route);
  const initial: ReadonlyArray<ModelMessage> = [{ role: "user", content: options.prompt.user }];

  const first = yield* callAndRecord({
    options,
    route,
    messages: initial,
    promptVersion: options.promptVersion,
    problems: firstAnswerProblems(options),
  });

  return yield* Match.valueTags(first, {
    Solved: ({ value, costUsd }) =>
      Effect.succeed<StoryRouteOutcome<A>>({
        _tag: "Solved",
        value,
        repaired: false,
        costUsd,
        model,
      }),
    Failed: ({ error }) =>
      Effect.succeed<StoryRouteOutcome<A>>({
        _tag: "Failed",
        reason: failedOutcome(error),
        costUsd: Option.none(),
        model,
      }),
    Unsolved: ({ repair, costUsd }) =>
      callAndRecord({
        options,
        route,
        messages: [...initial, ...repair],
        promptVersion: `${options.promptVersion}+repair.${STORY_REPAIR_PROMPT_VERSION}`,
        problems: options.problems,
      }).pipe(Effect.map((repaired) => repairedOutcome({ repaired, spent: costUsd, model }))),
  });
});

export const runStoryTask = Effect.fn("stories.task.run")(function* <A, I>(
  options: RunStoryTaskOptions<A, I>,
) {
  const route = yield* loadStoryTaskRoute(options.task);

  yield* Effect.annotateCurrentSpan({
    "story.task": options.task,
    "story.prompt_version": options.promptVersion,
    "organization.id": options.organizationId,
  });

  const [elapsed, outcome] = yield* Effect.timed(
    Effect.gen(function* () {
      const primary = yield* attemptRoute({ options, route: route.primary });
      const fallback = Option.filter(
        storyFallbackRoute(route),
        () => primary._tag === "Failed" && primary.reason === "unavailable",
      );

      return yield* Option.match(fallback, {
        onNone: () => Effect.succeed(primary),
        onSome: (next) =>
          Effect.logWarning("A story model is unavailable; using the fallback route", {
            task: options.task,
            model: storyRouteModel(route.primary),
            fallback: storyRouteModel(next),
          }).pipe(
            Effect.andThen(attemptRoute({ options, route: next })),
            Effect.map(
              (retried): StoryRouteOutcome<A> => ({
                ...retried,
                costUsd: addCostUsd(primary.costUsd, retried.costUsd),
              }),
            ),
          ),
      });
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "story.model": outcome.model,
    "story.outcome": outcome._tag,
  });

  return yield* Match.valueTags(outcome, {
    Solved: ({ value, repaired, costUsd, model }) =>
      Effect.succeed<StoryTaskResult<A>>({
        value,
        costUsd: Option.getOrNull(costUsd),
        latencyMs: Duration.toMillis(elapsed),
        repaired,
        model,
      }),
    Failed: ({ reason, costUsd, model }) =>
      Effect.fail(
        new StoryTaskFailedError({
          task: options.task,
          reason,
          model,
          costUsd: Option.getOrNull(costUsd),
        }),
      ),
  });
});
