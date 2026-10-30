import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { PassResult, PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { FrontierOptions } from "#circleChat/place/frontier";
import type { CallMeter } from "#evals/structuring/assign/meter";
import type { ModelPass, PaidPipeline, RulesPlacer } from "#evals/structuring/assign/pipelines";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { AssignPipeline } from "#evals/structuring/types";
import { Array, Effect, Either, Option, Ref } from "effect";
import { runFrontier } from "#circleChat/place/frontier";
import { buildAssignPrompt } from "#circleChat/prompts/assign";
import { recordCall } from "#evals/structuring/assign/meter";
import { unplaced } from "#evals/structuring/assign/pipelines";
import { peopleOf } from "#evals/structuring/cardTasks/conversation";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";

export const EVAL_ORGANIZATION_ID = "structuring-eval";

const ASSIGN_OUTPUT_OVERHEAD_TOKENS = 40;

const ASSIGN_OUTPUT_TOKENS_PER_TARGET = 30;

export const assignOutputTokens = (targets: number) =>
  ASSIGN_OUTPUT_OVERHEAD_TOKENS + ASSIGN_OUTPUT_TOKENS_PER_TARGET * targets;

interface ModelRequest {
  readonly pass: ModelPass;
  readonly request: PlacementRequest;
  readonly script: ChatScript;
}

const frontierOptions = ({ pass, request, script }: ModelRequest): FrontierOptions => ({
  context: {
    organizationId: EVAL_ORGANIZATION_ID,
    teamId: request.circleId,
    task: "assign",
    role: "primary",
    pass: request.pass,
  },
  route: pass.route,
  reasoning: pass.reasoning,
  people: peopleOf(script),
  statuses: Option.none(),
  privacy: false,
  promiseActs: pass.promiseActs,
});

interface MeteredCallOptions extends ModelRequest {
  readonly pipeline: AssignPipeline;
  readonly meter: CallMeter;
}

const meteredCall = ({ pipeline, meter, ...model }: MeteredCallOptions) =>
  Effect.either(runFrontier(model.request, frontierOptions(model))).pipe(
    Effect.tap((outcome) =>
      recordCall(meter, {
        pipeline,
        pass: model.request.pass,
        targets: model.request.targets.length,
        ...Either.match(outcome, {
          onLeft: (error) => ({
            costUsd: Option.none<number>(),
            latencyMs: Option.none<number>(),
            failure: Option.some(error._tag),
            fallback: Option.none<string>(),
          }),
          onRight: ({ call }) => ({
            costUsd: call.costUsd,
            latencyMs: Option.some(call.latencyMs),
            failure: Option.none<string>(),
            fallback: call.fallbackReason,
          }),
        }),
      }),
    ),
    Effect.map(
      Either.match({
        onLeft: (): PassResult => unplaced(model.request),
        onRight: ({ result }) => model.pass.relabel(result),
      }),
    ),
  );

export const meteredSpec = (pipeline: PaidPipeline, meter: CallMeter) => ({
  name: pipeline.name,
  config: pipeline.config,
  concurrency: FRONTIER_CONCURRENCY,
  paid: true,
  identity: pipeline.identity,
  placerFor: (script: ChatScript) => (request: PlacementRequest) =>
    Option.match(pipeline.modelPass(request.pass), {
      onNone: () => pipeline.withoutModel(request),
      onSome: (pass) => meteredCall({ pipeline: pipeline.name, meter, pass, request, script }),
    }),
});

export const plannedCall = ({ pass, request, script }: ModelRequest): PlannedCall => ({
  label: pass.label,
  model: pass.route.primary.model,
  reasoning: pass.reasoning,
  prompt: buildAssignPrompt({
    request,
    people: peopleOf(script),
    statuses: Option.none(),
    promiseActs: pass.promiseActs,
  }).prompt,
  outputTokens: assignOutputTokens(request.targets.length),
});

export interface PlannedSpecOptions {
  readonly pipeline: PaidPipeline;
  readonly tiers: RulesPlacer;
  readonly calls: Ref.Ref<ReadonlyArray<PlannedCall>>;
}

export const plannedSpec = ({ pipeline, tiers, calls }: PlannedSpecOptions) => ({
  name: pipeline.name,
  config: pipeline.config,
  concurrency: 1,
  paid: false,
  identity: pipeline.identity,
  placerFor: (script: ChatScript) => (request: PlacementRequest) =>
    Option.match(pipeline.modelPass(request.pass), {
      onNone: () => pipeline.withoutModel(request),
      onSome: (pass) =>
        Ref.update(calls, Array.append(plannedCall({ pass, request, script }))).pipe(
          Effect.zipRight(tiers(request)),
        ),
    }),
});
