import type { AiError, Prompt, Response } from "@effect/ai";
import type { Cause } from "effect";
import type { ConnectorToolHit } from "./catalogIndex";
import type { ConnectorSearchQuery } from "./searchRank";
import { LanguageModel } from "@effect/ai";
import { OpenRouterClient, OpenRouterLanguageModel } from "@effect/ai-openrouter";
import { Array, Clock, Config, Duration, Effect, Either, Exit, Match, Option } from "effect";
import {
  AiObservability,
  outcomeFromCause,
  promptToPostHogMessages,
  responseFinish,
  responsePartsToPostHogChoices,
  usageFromEffectAi,
} from "#services/aiObservability/index";
import {
  applyPicks,
  RERANK_CANDIDATES,
  RerankOrder,
  rerankPrompt,
  validPicks,
} from "./searchRerankPrompt";

export const RERANK_MODEL = "openai/gpt-6-luna";

export const RERANK_TIMEOUT = Duration.seconds(2);

export const CONNECTED_TOOLS_RERANK_CONFIG = "CONNECTED_TOOLS_RERANK";

const RERANK_REASONING_EFFORT = "none";

const RERANK_OBJECT_NAME = "tool_order";

const RERANK_GENERATION_NAME = "connected_tools_rerank";

const RERANK_MODEL_PARAMETERS = {
  reasoning_effort: RERANK_REASONING_EFFORT,
  response_format: "json_schema",
  stream: false,
};

const MIN_RERANK_CANDIDATES = 2;

export type RerankOutcome =
  | "reranked"
  | "timeout"
  | "invalid"
  | "error"
  | "skipped"
  | "off"
  | "unavailable";

export const readRerankEnabled = Config.boolean(CONNECTED_TOOLS_RERANK_CONFIG).pipe(
  Config.withDefault(true),
  Effect.catchAll((error) =>
    Effect.logWarning("Connected-tools rerank config is invalid; reranking is off", error).pipe(
      Effect.as(false),
    ),
  ),
);

const generationResult = (content: ReadonlyArray<Response.AnyPart>) => {
  const finish = responseFinish(content);

  return {
    output: responsePartsToPostHogChoices(content),
    usage: Option.getOrUndefined(Option.map(finish, (part) => usageFromEffectAi(part.usage))),
    stopReason: Option.getOrUndefined(Option.map(finish, (part) => part.reason)),
    totalCostUsd: Option.getOrUndefined(
      Option.flatMapNullable(finish, (part) => part.metadata.openrouter?.usage?.cost),
    ),
  };
};

interface CaptureRerankOptions {
  readonly exit: Exit.Exit<{ readonly content: ReadonlyArray<Response.AnyPart> }, unknown>;
  readonly prompt: Prompt.RawInput;
  readonly startedAt: number;
}

const captureRerank = Effect.fn("connectedTools.search.rerank.capture")(function* ({
  exit,
  prompt,
  startedAt,
}: CaptureRerankOptions) {
  const observability = yield* Effect.serviceOption(AiObservability);

  if (Option.isNone(observability)) return;

  const endedAt = yield* Clock.currentTimeMillis;

  yield* observability.value.captureGeneration({
    modelProvider: "OpenRouter",
    model: RERANK_MODEL,
    input: promptToPostHogMessages(prompt),
    latencyMs: endedAt - startedAt,
    startedAt,
    modelParameters: RERANK_MODEL_PARAMETERS,
    spanName: RERANK_GENERATION_NAME,
    properties: { feature: "connected_tools", task: "rerank" },
    ...Exit.match(exit, {
      onSuccess: ({ content }) => generationResult(content),
      onFailure: outcomeFromCause,
    }),
  });
});

interface RequestOrderOptions {
  readonly client: OpenRouterClient.Service;
  readonly prompt: Prompt.RawInput;
}

const requestOrder = Effect.fn("connectedTools.search.rerank.request")(function* ({
  client,
  prompt,
}: RequestOrderOptions) {
  const startedAt = yield* Clock.currentTimeMillis;

  const response = yield* LanguageModel.generateObject({
    prompt,
    schema: RerankOrder,
    objectName: RERANK_OBJECT_NAME,
  }).pipe(
    Effect.provide(
      OpenRouterLanguageModel.model(RERANK_MODEL, {
        reasoning: { effort: RERANK_REASONING_EFFORT },
      }),
    ),
    Effect.provideService(OpenRouterClient.OpenRouterClient, client),
    Effect.onExit((exit) => captureRerank({ exit, prompt, startedAt })),
  );

  return response.value.order;
});

const failureOutcome = (error: AiError.AiError | Cause.TimeoutException) =>
  Match.value(error).pipe(
    Match.tag("TimeoutException", (): RerankOutcome => "timeout"),
    Match.tag("MalformedOutput", (): RerankOutcome => "invalid"),
    Match.orElse((): RerankOutcome => "error"),
  );

export interface RerankedHits {
  readonly outcome: RerankOutcome;
  readonly hits: ReadonlyArray<ConnectorToolHit>;
}

export interface RerankHitsOptions {
  readonly query: ConnectorSearchQuery;
  readonly hits: ReadonlyArray<ConnectorToolHit>;
  readonly pinned: boolean;
  readonly enabled: boolean;
}

const skippedOutcome = ({ hits, pinned, enabled }: RerankHitsOptions) =>
  Match.value({ enabled, pinned, few: hits.length < MIN_RERANK_CANDIDATES }).pipe(
    Match.when({ enabled: false }, () => Option.some<RerankOutcome>("off")),
    Match.when({ pinned: true }, () => Option.some<RerankOutcome>("skipped")),
    Match.when({ few: true }, () => Option.some<RerankOutcome>("skipped")),
    Match.orElse(() => Option.none<RerankOutcome>()),
  );

interface RerankWithModelOptions extends RerankHitsOptions {
  readonly client: OpenRouterClient.Service;
}

const rerankWithModel = Effect.fn("connectedTools.search.rerank.model")(function* ({
  client,
  query,
  hits,
}: RerankWithModelOptions) {
  const candidates = Array.take(hits, RERANK_CANDIDATES);
  const [elapsed, result] = yield* Effect.timed(
    requestOrder({ client, prompt: rerankPrompt({ query, candidates }) }).pipe(
      Effect.timeout(RERANK_TIMEOUT),
      Effect.either,
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "connectedTools.rerank.latency_ms": Duration.toMillis(elapsed),
    "connectedTools.rerank.candidates": candidates.length,
  });

  return Either.match(result, {
    onLeft: (error): RerankedHits => ({ outcome: failureOutcome(error), hits }),
    onRight: (order) =>
      Option.match(validPicks(order, candidates.length), {
        onNone: (): RerankedHits => ({ outcome: "invalid", hits }),
        onSome: (picks): RerankedHits => ({ outcome: "reranked", hits: applyPicks(hits, picks) }),
      }),
  });
});

export const rerankHits = Effect.fn("connectedTools.search.rerank")(function* (
  options: RerankHitsOptions,
) {
  const client = yield* Effect.serviceOption(OpenRouterClient.OpenRouterClient);

  const reranked = yield* Option.match(skippedOutcome(options), {
    onSome: (outcome) => Effect.succeed<RerankedHits>({ outcome, hits: options.hits }),
    onNone: () =>
      Option.match(client, {
        onNone: () => Effect.succeed<RerankedHits>({ outcome: "unavailable", hits: options.hits }),
        onSome: (service) => rerankWithModel({ ...options, client: service }),
      }),
  });

  yield* Effect.annotateCurrentSpan("connectedTools.rerank.outcome", reranked.outcome);

  return reranked;
});
