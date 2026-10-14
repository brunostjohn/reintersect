import type { People, StatusSet } from "@reintersect/chat-structuring/contract";
import type { Placement } from "@reintersect/chat-structuring/rules";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { ReasoningEffort } from "#ai";
import type { AliasMapping } from "#circleChat/prompts/aliases";
import type { AssignModelOutput } from "#circleChat/prompts/assign";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type { ProviderRoute, RouteCallContext, TaskRoute } from "#circleChat/route/types";
import type {
  AssignCallOutcome,
  AssignCallRecord,
  PipelineRun,
  RawAnswer,
} from "#circleChat/types";
import { Array, Duration, Effect, Option, type Schema } from "effect";
import { generateObject } from "#ai";
import { PROVISIONAL_BELOW, UNPRICED_CALL_USD } from "#circleChat/constants";
import { applyInlineReplyPrior } from "#circleChat/place/hysteresis";
import { promiseActsOf } from "#circleChat/promiseActs";
import { fromAssignAliases } from "#circleChat/prompts/aliases";
import {
  AssignModelOutputSchema,
  AssignPlacementOutputSchema,
  assignPromptVersion,
  assignRepairSuffix,
  buildAssignPrompt,
  STRUCTURING_ASSIGN_PROMPT_NAME,
} from "#circleChat/prompts/assign";
import { appendToPrompt, generationPrompt, structuringCacheKey } from "#circleChat/prompts/cache";
import { ProviderNotConfiguredError } from "#circleChat/route/errors";
import { structuringObservability, withStructuringTrace } from "#circleChat/route/observability";
import { withStructuringModelRetry } from "#circleChat/route/retry";
import { callWithFallback } from "#circleChat/route/run";
import { tierRequest } from "#circleChat/route/tier";

const EMPTY_OUTPUT: AssignModelOutput = { assignments: [], newConversations: [] };

export interface FrontierOptions {
  readonly context: RouteCallContext;
  readonly route: TaskRoute;
  readonly reasoning: ReasoningEffort;
  readonly people: People;
  readonly statuses: Option.Option<StatusSet>;
  readonly privacy: boolean;
  readonly promiseActs: boolean;
}

interface AssignCallOptions {
  readonly prompt: StructuringPrompt;
  readonly route: ProviderRoute;
  readonly options: FrontierOptions;
  readonly call: "initial" | "repair";
}

const callAssign = Effect.fn("circleChat.place.assignCall")(function* ({
  prompt,
  route,
  options,
  call,
}: AssignCallOptions) {
  if (route.provider !== "openrouter") {
    return yield* new ProviderNotConfiguredError({ provider: route.provider, task: "assign" });
  }

  const answer = <A extends AssignModelOutput, I extends Record<string, unknown>>(
    schema: Schema.Schema<A, I>,
  ) =>
    generateObject({
      model: route.model,
      prompt: generationPrompt(prompt),
      schema,
      reasoningEffort: options.reasoning,
      ...tierRequest(route),
      observability: structuringObservability({
        context: options.context,
        route: { ...route, reasoning: options.reasoning },
        promptName: STRUCTURING_ASSIGN_PROMPT_NAME,
        promptVersion: assignPromptVersion(options.promiseActs),
        call,
      }),
    });

  return yield* Effect.if(options.promiseActs, {
    onTrue: () => answer(AssignModelOutputSchema),
    onFalse: () => answer(AssignPlacementOutputSchema),
  }).pipe(
    withStructuringModelRetry,
    Effect.map(({ value, costUsd }) => ({
      value,
      costUsd: Option.fromNullable(costUsd),
      outcome: "answered" as const,
    })),
    Effect.catchTag("MalformedOutput", () =>
      Effect.succeed({
        value: EMPTY_OUTPUT,
        costUsd: Option.some(UNPRICED_CALL_USD),
        outcome: "malformed" as const,
      }),
    ),
  );
});

interface AnsweredCall {
  readonly value: AssignModelOutput;
  readonly costUsd: Option.Option<number>;
  readonly outcome: AssignCallOutcome;
}

interface CallRecordOptions {
  readonly call: AssignCallRecord["call"];
  readonly route: ProviderRoute;
  readonly answered: AnsweredCall;
  readonly errors: ReadonlyArray<string>;
}

const servedTier = ({ tier }: ProviderRoute) => (tier === undefined ? {} : { serviceTier: tier });

const callRecord = ({ call, route, answered, errors }: CallRecordOptions): AssignCallRecord => ({
  call,
  provider: route.provider,
  model: route.model,
  outcome: answered.outcome,
  answer: answered.outcome === "answered" ? answered.value : null,
  errors,
  costUsd: Option.getOrNull(answered.costUsd),
  ...servedTier(route),
});

const failedRepair = (route: ProviderRoute): AssignCallRecord => ({
  call: "repair",
  provider: route.provider,
  model: route.model,
  outcome: "failed",
  answer: null,
  errors: [],
  costUsd: null,
  ...servedTier(route),
});

const rawAnswers = (mapping: AliasMapping) =>
  new Map(
    Array.map(
      mapping.output.assignments,
      ({ messageId, conversation, confidence }): readonly [string, RawAnswer] => [
        messageId,
        { conversation, confidence },
      ],
    ),
  );

const placementsOf = (mapping: AliasMapping, request: PlacementRequest): ReadonlyArray<Placement> =>
  applyInlineReplyPrior({
    request,
    placements: Array.map(
      mapping.output.assignments,
      ({ messageId, conversation, confidence }) => ({
        messageId,
        conversation,
        confidence,
        provisional: confidence < PROVISIONAL_BELOW,
        pinned: false,
        overridable: false,
        source: "frontier",
        batch: Option.some({
          batchId: request.batchId,
          position: Array.findFirstIndex(request.targets, ({ id }) => id === messageId),
          inBatchRef: Option.none(),
        }),
      }),
    ),
  });

const addCosts = (left: Option.Option<number>, right: Option.Option<number>) =>
  Option.orElse(
    Option.zipWith(left, right, (a, b) => a + b),
    () => Option.orElse(left, () => right),
  );

export const runFrontier = Effect.fn("circleChat.place.frontier")(
  function* (request: PlacementRequest, options: FrontierOptions) {
    const { parts, aliases } = buildAssignPrompt({
      request,
      people: options.people,
      statuses: options.statuses,
      promiseActs: options.promiseActs,
    });
    const prompt = {
      ...parts,
      cacheKey: structuringCacheKey({
        task: "assign",
        variant: options.reasoning,
        scopeId: options.context.teamId,
      }),
    };
    const [elapsed, routed] = yield* Effect.timed(
      callWithFallback({
        route: options.route,
        call: (route) => callAssign({ prompt, route, options, call: "initial" }),
      }),
    );
    const first = fromAssignAliases(routed.value.value, aliases);
    const initialCall = callRecord({
      call: "initial",
      route: routed.route,
      answered: routed.value,
      errors: first.errors,
    });
    const repaired = yield* Effect.if(Array.isNonEmptyReadonlyArray(first.errors), {
      onTrue: () =>
        callAssign({
          prompt: appendToPrompt(
            prompt,
            assignRepairSuffix({ output: routed.value.value, errors: first.errors }),
          ),
          route: routed.route,
          options,
          call: "repair",
        }).pipe(
          Effect.map((answered) => {
            const mapping = fromAssignAliases(answered.value, aliases);

            return {
              mapping,
              output: answered.outcome === "answered" ? answered.value : routed.value.value,
              costUsd: answered.costUsd,
              calls: [
                initialCall,
                callRecord({
                  call: "repair",
                  route: routed.route,
                  answered,
                  errors: mapping.errors,
                }),
              ],
            };
          }),
          Effect.catchAll(() =>
            Effect.logWarning("The structuring repair call failed; keeping the first answer", {
              teamId: options.context.teamId,
            }).pipe(
              Effect.as({
                mapping: first,
                output: routed.value.value,
                costUsd: Option.none<number>(),
                calls: [initialCall, failedRepair(routed.route)],
              }),
            ),
          ),
        ),
      onFalse: () =>
        Effect.succeed({
          mapping: first,
          output: routed.value.value,
          costUsd: Option.none<number>(),
          calls: [initialCall],
        }),
    });
    const placements = placementsOf(repaired.mapping, request);

    return {
      pipeline: "frontier",
      call: {
        provider: routed.route.provider,
        model: Option.some(routed.route.model),
        promptVersion: Option.some(assignPromptVersion(options.promiseActs)),
        costUsd: addCosts(routed.value.costUsd, repaired.costUsd),
        latencyMs: Duration.toMillis(elapsed),
        fallbackReason: Option.map(routed.unavailable, ({ provider }) => `${provider}_unavailable`),
      },
      result: {
        placements,
        escalated: [
          ...repaired.mapping.unplacedIds,
          ...Array.filterMap(placements, ({ messageId, provisional }) =>
            Option.liftPredicate(messageId, () => provisional),
          ),
        ],
      },
      newConversations: repaired.mapping.output.newConversations,
      failedIds: repaired.mapping.unplacedIds,
      trace: {
        answers: rawAnswers(repaired.mapping),
        calls: repaired.calls,
        scored: new Map(),
        promiseActs: promiseActsOf(repaired.output, aliases),
      },
    } satisfies PipelineRun;
  },
  (effect, request, options) =>
    effect.pipe(
      withStructuringTrace({
        context: options.context,
        requestKey: request.batchId,
        privacy: options.privacy,
      }),
    ),
);

export const frontierPlacer = (options: FrontierOptions) => (request: PlacementRequest) =>
  Effect.map(runFrontier(request, options), ({ result }) => result);
