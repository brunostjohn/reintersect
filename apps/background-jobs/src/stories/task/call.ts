import type { AiGenerationError } from "@reintersect/effect/errors";
import type { StoryTask } from "#stories/model/routes";
import type {
  StoryModelCallOptions,
  StoryModelMalformed,
  StoryModelReply,
} from "#stories/task/types";
import {
  decodeEffectOutput,
  generateText,
  makePostHogTelemetry,
  readProviderFailure,
} from "@reintersect/effect/ai";
import { NoObjectGeneratedError } from "ai";
import { Duration, Effect, Match, Option } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { isTransientStatus, makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { routeCostUsd } from "#stories/model/cost";
import { storyModelSettings, storyObjectOutput } from "#stories/model/language";
import { storyRouteModel, storyRouteProvider, storyRouteReasoning } from "#stories/model/routes";
import { StoryModelCallError } from "#stories/task/errors";

const STORY_TELEMETRY_FEATURE = "stories";

const MODEL_NOT_FOUND_STATUS = 404;

const UNPARSEABLE_ANSWER = "The answer wasn't valid JSON.";

const EMPTY_ANSWER = "The answer was empty.";

const withStoryModelRetry = withModelRetry(
  makeModelRetrySchedule({
    base: Duration.seconds(1),
    delayCap: Duration.seconds(8),
    totalBudget: Duration.seconds(45),
  }),
);

interface CallFailure {
  readonly failure: StoryModelCallError["failure"];
  readonly status: number | null;
}

const statusFailure = (status: number) =>
  Match.value(status).pipe(
    Match.when(isTransientStatus, () => "transport" as const),
    Match.when(MODEL_NOT_FOUND_STATUS, () => "unavailable" as const),
    Match.orElse(() => "rejected" as const),
  );

const providerFailure = (originalError: Option.Option<unknown>): CallFailure =>
  Option.match(Option.flatMap(originalError, readProviderFailure), {
    onNone: () => ({ failure: "rejected", status: null }),
    onSome: ({ status, error }) =>
      Option.match(status, {
        onNone: () => ({ failure: error.isRetryable ? "transport" : "rejected", status: null }),
        onSome: (code) => ({ failure: statusFailure(code), status: code }),
      }),
  });

const failureMessage = ({ failure, status }: CallFailure) =>
  Match.value(failure).pipe(
    Match.when("transport", () => `Transport error (${status ?? "no response"})`),
    Match.when("unavailable", () => `Model unavailable (${status})`),
    Match.when("rejected", () => `Request rejected (${status ?? "no response"})`),
    Match.exhaustive,
  );

const generationFailure = (model: string, error: AiGenerationError) =>
  Match.value(error.cause).pipe(
    Match.tag("AINoObjectGeneratedErrorCause", ({ originalError }) => {
      const text = Option.flatMapNullable(
        Option.filter(originalError, NoObjectGeneratedError.isInstance),
        (unparsed) => unparsed.text,
      );

      return Effect.succeed<StoryModelMalformed>({
        _tag: "Malformed",
        text,
        output: text,
        issues: UNPARSEABLE_ANSWER,
        costUsd: Option.none(),
      });
    }),
    Match.orElse((cause) => {
      const failure = providerFailure(
        "originalError" in cause ? cause.originalError : Option.none(),
      );

      return Effect.fail(
        new StoryModelCallError({ model, ...failure, message: failureMessage(failure) }),
      );
    }),
  );

const storyTaskSpan = (task: StoryTask) => `story_${task}`;

const generateStoryAnswer = Effect.fn("stories.task.generate")(function* <A, I>({
  route,
  schema,
  instructions,
  messages,
  telemetry,
}: StoryModelCallOptions<A, I>) {
  const settings = yield* storyModelSettings({ route, instructions, toolLoop: false });

  const traced = Option.fromNullable(telemetry);
  const posthog = yield* Effect.transposeMapOption(traced, ({ task, promptVersion }) =>
    makePostHogTelemetry({
      modelProvider: storyRouteProvider(route),
      prompt: { name: `story-${task}`, version: promptVersion },
      spanName: storyTaskSpan(task),
      properties: { feature: STORY_TELEMETRY_FEATURE, task },
      modelParameters: { reasoning_effort: storyRouteReasoning(route) },
    }),
  );

  return yield* generateText({
    ...settings,
    messages: [...messages],
    output: storyObjectOutput(route, schema),
    maxRetries: 0,
    telemetry: {
      isEnabled: Option.isSome(posthog),
      functionId: Option.getOrUndefined(Option.map(traced, ({ task }) => storyTaskSpan(task))),
      recordInputs: false,
      recordOutputs: false,
      integrations: Option.toArray(posthog),
    },
  });
});

export const callStoryModel = Effect.fn("stories.task.callModel")(function* <A, I>(
  options: StoryModelCallOptions<A, I>,
) {
  const { route, schema, telemetry } = options;
  const model = storyRouteModel(route);

  yield* Effect.annotateCurrentSpan({
    "story.model": model,
    "story.reasoning": storyRouteReasoning(route),
  });

  return yield* generateStoryAnswer(options).pipe(
    Effect.scoped,
    withAiPrivacyWhen(Option.exists(Option.fromNullable(telemetry), ({ privacy }) => privacy)),
    Effect.flatMap((result) => {
      const costUsd = routeCostUsd(route, result.steps);
      const text = Option.some(result.text);

      return Option.match(Option.liftThrowable(() => result.output)(), {
        onNone: () =>
          Effect.succeed<StoryModelReply<A>>({
            _tag: "Malformed",
            text,
            output: Option.none(),
            issues: EMPTY_ANSWER,
            costUsd,
          }),
        onSome: (output) =>
          decodeEffectOutput(schema)(output).pipe(
            Effect.map(
              (value): StoryModelReply<A> => ({
                _tag: "Answer",
                value,
                output,
                text: result.text,
                costUsd,
              }),
            ),
            Effect.catchTag("ModelOutputDecodeError", ({ issues }) =>
              Effect.succeed<StoryModelReply<A>>({
                _tag: "Malformed",
                text,
                output: Option.some(output),
                issues,
                costUsd,
              }),
            ),
          ),
      });
    }),
    Effect.catchTag("AiGenerationError", (error) => generationFailure(model, error)),
    withStoryModelRetry,
  );
});
