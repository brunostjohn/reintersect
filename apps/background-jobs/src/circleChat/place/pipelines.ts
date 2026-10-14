import type { People, StatusSet } from "@reintersect/chat-structuring/contract";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { FrontierOptions } from "#circleChat/place/frontier";
import type { RouteRole } from "#circleChat/route/types";
import type {
  CircleScope,
  PlacementPass,
  PlacementPipeline,
  ShadowPipelineSetting,
  ShadowRun,
  StructuringSettings,
} from "#circleChat/types";
import { Cause, Effect, Option } from "effect";
import { runCascadePipeline } from "#circleChat/place/cascade";
import { runFrontier } from "#circleChat/place/frontier";
import { assignRecheckReasoning, loadTaskRoute } from "#circleChat/route/config";
import { isRouteUnavailable } from "#circleChat/route/errors";
import { servedRoute } from "#circleChat/route/ultrafast";

export interface PipelineChoice {
  readonly primary: PlacementPipeline;
  readonly shadow: ShadowPipelineSetting;
}

export const choosePipelines = (
  settings: Pick<StructuringSettings, "primary" | "shadow">,
): PipelineChoice => ({
  primary: settings.primary,
  shadow: settings.shadow === settings.primary ? "none" : settings.shadow,
});

export interface RunPipelineOptions {
  readonly pipeline: PlacementPipeline;
  readonly request: PlacementRequest;
  readonly frontier: (role: RouteRole) => FrontierOptions;
  readonly role: RouteRole;
}

export const runPipeline = ({ pipeline, request, frontier, role }: RunPipelineOptions) =>
  Effect.if(pipeline === "frontier", {
    onTrue: () => runFrontier(request, frontier(role)),
    onFalse: () => runCascadePipeline(request),
  });

export interface RunShadowPipelineOptions extends Omit<RunPipelineOptions, "pipeline" | "role"> {
  readonly pipeline: ShadowPipelineSetting;
}

export const runShadowPipeline = ({ pipeline, ...options }: RunShadowPipelineOptions) =>
  Effect.transposeMapOption(
    Option.liftPredicate(pipeline, (setting): setting is PlacementPipeline => setting !== "none"),
    (shadow) =>
      runPipeline({ ...options, pipeline: shadow, role: "shadow" }).pipe(
        Effect.map((run): ShadowRun => ({ _tag: "Ran", run })),
        Effect.catchIf(isRouteUnavailable, () =>
          Effect.succeed<ShadowRun>({ _tag: "Unavailable", pipeline: shadow }),
        ),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("A structuring shadow pipeline failed", {
            pipeline: shadow,
            cause: Cause.pretty(cause),
          }).pipe(Effect.as<ShadowRun>({ _tag: "Failed", pipeline: shadow })),
        ),
      ),
  );

export interface RunPlacementPipelinesOptions {
  readonly circle: CircleScope;
  readonly pass: PlacementPass;
  readonly request: PlacementRequest;
  readonly people: People;
  readonly statuses: Option.Option<StatusSet>;
  readonly privacy: boolean;
  readonly settings: StructuringSettings;
  readonly ultrafast: boolean;
  readonly promiseActs: boolean;
}

export const runPlacementPipelines = Effect.fn("circleChat.place.pipelines")(function* ({
  circle,
  pass,
  request,
  people,
  statuses,
  privacy,
  settings,
  ultrafast,
  promiseActs,
}: RunPlacementPipelinesOptions) {
  const choice = choosePipelines(settings);
  const route = yield* loadTaskRoute("assign");
  const reasoning = pass === "recheck" ? yield* assignRecheckReasoning : route.primary.reasoning;
  const frontier = (role: RouteRole): FrontierOptions => ({
    context: {
      organizationId: circle.organizationId,
      teamId: circle.teamId,
      task: "assign",
      role,
      pass,
    },
    route: role === "primary" ? servedRoute(route, ultrafast) : route,
    reasoning,
    people,
    statuses,
    privacy,
    promiseActs,
  });
  const [primary, shadow] = yield* Effect.all(
    [
      runPipeline({ pipeline: choice.primary, request, frontier, role: "primary" }),
      runShadowPipeline({ pipeline: choice.shadow, request, frontier }),
    ],
    { concurrency: 2 },
  );

  return { primary, shadow };
});
