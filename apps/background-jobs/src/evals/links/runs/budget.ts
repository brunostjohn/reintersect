import {
  AiObservability,
  makeAiObservability,
  type SendAiEvent,
} from "@reintersect/effect/services";
import { Array, Config, Duration, Effect, HashMap, Layer, Option, pipe, Ref, Schema } from "effect";
import { makeModelRetrySchedule } from "#ai/modelResilience";
import { ReferenceContextGeneration } from "#referenceContext/generate";

const LINKS_EVAL_DEFAULT_CONCURRENCY = 4;

const LINKS_EVAL_MAX_CONCURRENCY = 16;

export const LINK_CONTEXT_JUDGE_TIMEOUT = Duration.minutes(1);

export const LINK_CONTEXT_JUDGE_RETRY = makeModelRetrySchedule({
  base: Duration.seconds(2),
  delayCap: Duration.seconds(20),
  totalBudget: Duration.minutes(2),
});

export const linksEvalConcurrency = Config.integer("LINKS_EVAL_CONCURRENCY").pipe(
  Config.withDefault(LINKS_EVAL_DEFAULT_CONCURRENCY),
  Config.map((value) => Math.min(Math.max(value, 1), LINKS_EVAL_MAX_CONCURRENCY)),
);

export const LinkEvalUsageSchema = Schema.Struct({
  calls: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  inputTokens: Schema.NullOr(Schema.Number),
  outputTokens: Schema.NullOr(Schema.Number),
  reasoningTokens: Schema.NullOr(Schema.Number),
  cachedInputTokens: Schema.NullOr(Schema.Number),
});

export type LinkEvalUsage = typeof LinkEvalUsageSchema.Type;

const sumKnown = (values: ReadonlyArray<number | null>) =>
  pipe(
    values,
    Array.reduce(Option.some(0), (total, value) =>
      Option.flatMap(total, (sum) =>
        Option.map(Option.fromNullable(value), (known) => sum + known),
      ),
    ),
    Option.getOrNull,
  );

export const combineLinkEvalUsage = (usages: ReadonlyArray<LinkEvalUsage>): LinkEvalUsage => ({
  calls: Array.reduce(usages, 0, (total, usage) => total + usage.calls),
  costUsd: sumKnown(Array.map(usages, (usage) => usage.costUsd)),
  inputTokens: sumKnown(Array.map(usages, (usage) => usage.inputTokens)),
  outputTokens: sumKnown(Array.map(usages, (usage) => usage.outputTokens)),
  reasoningTokens: sumKnown(Array.map(usages, (usage) => usage.reasoningTokens)),
  cachedInputTokens: sumKnown(Array.map(usages, (usage) => usage.cachedInputTokens)),
});

export const LINK_EVAL_NO_USAGE = combineLinkEvalUsage([]);

const GenerationEventSchema = Schema.Struct({
  event: Schema.Literal("$ai_generation"),
  properties: Schema.Struct({
    post_id: Schema.String,
    $ai_input_tokens: Schema.optional(Schema.Number),
    $ai_output_tokens: Schema.optional(Schema.Number),
    $ai_reasoning_tokens: Schema.optional(Schema.Number),
    $ai_cache_read_input_tokens: Schema.optional(Schema.Number),
  }),
});

interface GenerationTokens {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly reasoningTokens: number | null;
  readonly cachedInputTokens: number | null;
}

export class ContextGenerationUsage extends Effect.Service<ContextGenerationUsage>()(
  "@reintersect/background-jobs/evals/ContextGenerationUsage",
  {
    effect: Effect.gen(function* () {
      const recorded = yield* Ref.make(HashMap.empty<string, GenerationTokens>());

      return {
        send: (event: Parameters<SendAiEvent>[0]) =>
          Option.match(Schema.decodeUnknownOption(GenerationEventSchema)(event), {
            onNone: () => Effect.void,
            onSome: ({ properties }) =>
              Ref.update(
                recorded,
                HashMap.set(properties.post_id, {
                  inputTokens: properties.$ai_input_tokens ?? null,
                  outputTokens: properties.$ai_output_tokens ?? null,
                  reasoningTokens: properties.$ai_reasoning_tokens ?? null,
                  cachedInputTokens: properties.$ai_cache_read_input_tokens ?? null,
                }),
              ),
          }),
        take: (postId: string) =>
          Ref.modify(recorded, (tokens) => [
            HashMap.get(tokens, postId),
            HashMap.remove(tokens, postId),
          ]),
      };
    }),
  },
) {}

const recordingObservability = Layer.effect(
  AiObservability,
  Effect.map(
    ContextGenerationUsage,
    ({ send }) =>
      new AiObservability(
        makeAiObservability({ settings: { privacyMode: true, source: "eval" }, send }),
      ),
  ),
);

export const ContextGenerationLive = ReferenceContextGeneration.Default.pipe(
  Layer.provide(recordingObservability),
  Layer.provideMerge(ContextGenerationUsage.Default),
);
