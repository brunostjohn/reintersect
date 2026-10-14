import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { FrontierOptions } from "#circleChat/place/frontier";
import type {
  BatchPassResult,
  CircleScope,
  PipelineRun,
  RunBatchPassOptions,
  ShadowRun,
  StructuringMessage,
} from "#circleChat/types";
import { Array, Cause, Clock, Effect, Either, HashSet } from "effect";
import { structuringSettings } from "#circleChat/config";
import { toStructuringMessage } from "#circleChat/load/messages";
import { loadContext } from "#circleChat/load/request";
import { loadBatchTargetRows } from "#circleChat/load/rows";
import { TIER_TWO_SOURCE } from "#circleChat/place/cascade";
import { openCircle } from "#circleChat/place/circle";
import { runFrontier } from "#circleChat/place/frontier";
import { shadowRows } from "#circleChat/place/logRows";
import { placementInputSnapshot, writePlacementInputs } from "#circleChat/place/snapshot";
import { loadTierTwoRoute } from "#circleChat/route/config";
import { isRouteUnavailable } from "#circleChat/route/errors";

const asTierTwo = (run: PipelineRun): PipelineRun => ({
  ...run,
  pipeline: "cascade",
  result: {
    ...run.result,
    placements: Array.map(run.result.placements, (placement) => ({
      ...placement,
      source: TIER_TWO_SOURCE,
    })),
  },
});

const tierTwoShadow = (request: PlacementRequest, options: FrontierOptions) =>
  runFrontier(request, options).pipe(
    Effect.map((run): ShadowRun => ({ _tag: "Ran", run: asTierTwo(run) })),
    Effect.catchIf(isRouteUnavailable, () =>
      Effect.succeed<ShadowRun>({ _tag: "Unavailable", pipeline: "cascade" }),
    ),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("The tier 2 structuring shadow failed", {
        teamId: options.context.teamId,
        cause: Cause.pretty(cause),
      }).pipe(Effect.as<ShadowRun>({ _tag: "Failed", pipeline: "cascade" })),
    ),
  );

const loggedResult = (
  targets: ReadonlyArray<StructuringMessage>,
  remaining: boolean,
): BatchPassResult => ({
  _tag: "Logged",
  messageIds: Array.map(targets, ({ message }) => message.id),
  remaining,
});

interface LogBatchOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
}

const logBatch = Effect.fn("circleChat.place.batchTargets")(function* ({
  circle,
  requestKey,
}: LogBatchOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const { rows, remaining } = yield* loadBatchTargetRows({ teamId: circle.teamId, nowMs });
  const targets = Array.filter(Array.map(rows, toStructuringMessage), ({ message }) =>
    HashSet.has(settings.sources, message.source),
  );

  if (!Array.isNonEmptyReadonlyArray(targets)) {
    return { _tag: "Skipped", reason: "no_targets", remaining } satisfies BatchPassResult;
  }

  const { request, people, statuses, privacy } = yield* loadContext({
    circle,
    requestKey,
    pass: "batch",
    targetIds: [],
    nowMs,
    sources: settings.sources,
    targets,
  });
  const route = yield* loadTierTwoRoute;
  const shadow = yield* tierTwoShadow(request, {
    context: {
      organizationId: circle.organizationId,
      teamId: circle.teamId,
      task: "assign",
      role: "shadow",
      pass: "batch",
    },
    route,
    reasoning: route.primary.reasoning,
    people,
    statuses,
    privacy,
    promiseActs: false,
  });

  yield* writePlacementInputs({
    snapshot: placementInputSnapshot(circle.teamId, request),
    rows: shadowRows(
      {
        teamId: circle.teamId,
        requestKey,
        pass: "batch",
        cards: request.cards,
        targets: Array.map(targets, ({ message, filing }) => ({ messageId: message.id, filing })),
      },
      shadow,
    ),
  });

  return loggedResult(targets, remaining);
});

export const runBatchPass = Effect.fn("circleChat.place.batch")(function* ({
  teamId,
  requestKey,
}: RunBatchPassOptions) {
  const opened = yield* openCircle(teamId);

  return yield* Either.match(opened, {
    onLeft: (reason) =>
      Effect.succeed<BatchPassResult>({ _tag: "Skipped", reason, remaining: false }),
    onRight: (circle) => logBatch({ circle, requestKey }),
  });
});
