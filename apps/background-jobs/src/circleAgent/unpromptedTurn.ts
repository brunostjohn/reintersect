import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentModelResolution } from "./loopTypes";
import type { CircleAgentModelTurn, CircleAgentTurnSummary } from "./turnRunTypes";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type {
  CircleAgentUnpromptedTurnPayload,
  UnpromptedCommitted,
  UnpromptedOrigin,
} from "./unpromptedTypes";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option, Order } from "effect";
import { failDetectionLog } from "#circleChat/proactive/detectionLog";
import { circleAgentProactiveEnabled } from "#circleChat/proactive/spend";
import { routeAcceptsImages } from "./model";
import { holdCircleAgentUnpromptedLock } from "./threadLock";
import { endingFromPlan, planForEnding } from "./turnEndings";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";
import { CircleAgentTurnSteps } from "./turnRunTypes";
import { completeTurn, persistPlan } from "./turnState";
import { modelLoopTurn } from "./turnSteps";
import { recordUnpromptedTurnAnalytics } from "./unpromptedAnalytics";
import { loadUnpromptedDetection } from "./unpromptedMaterial";
import {
  anchorPostIds,
  claimUnpromptedTurn,
  openTurnOnPosts,
  personTurnSince,
  unpromptedTurnIds,
} from "./unpromptedState";
import { CircleAgentUnpromptedSteps } from "./unpromptedSteps";
import { committed, unpromptedJobKey } from "./unpromptedTypes";

const settledAs = (outcome: CircleAgentOutcome): CircleAgentTurnSummary => ({
  outcome,
  failureReason: Option.none(),
  run: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
});

const QUIET = settledAs("quiet");

const FAILED = settledAs("failed");

const NO_MODEL = settledAs("no_model");

const SUPERSEDED = settledAs("superseded");

const INVALID_ANCHOR: CircleAgentTurnSummary = {
  ...QUIET,
  failureReason: Option.some("invalid_anchor"),
};

const settledFrom = ({ outcome, failureReason }: UnpromptedCommitted): CircleAgentTurnSummary => ({
  ...settledAs(outcome),
  failureReason,
});

const modelSummary = (
  { outcome, failureReason }: UnpromptedCommitted,
  modelTurn: CircleAgentModelTurn,
): CircleAgentTurnSummary => ({
  ...settledAs(outcome),
  failureReason: Option.orElse(failureReason, () =>
    Option.map(
      Option.liftPredicate(modelTurn.ending, CircleAgentTurnEnding.$is("ModelFailed")),
      ({ reason }) => reason,
    ),
  ),
  model: modelTurn.model,
  connectionsAvailable: modelTurn.connectionsAvailable,
});

const detectionIdOf = (origin: UnpromptedOrigin) =>
  Match.value(origin).pipe(
    Match.tagsExhaustive({
      Proactive: ({ detectionId }) => Option.some(detectionId),
      Overlap: ({ detectionId }) => Option.some(detectionId),
      Routine: () => Option.none<string>(),
      Watch: () => Option.none<string>(),
    }),
  );

const detectionTeamIds = ({ circleId, anchor }: CircleAgentUnpromptedTurnPayload) =>
  Array.dedupe([
    circleId,
    ...(anchor._tag === "Overlap" ? [anchor.homeTeamId, anchor.otherTeamId] : []),
  ]);

const failOriginDetection = (payload: CircleAgentUnpromptedTurnPayload) =>
  Effect.transposeMapOption(detectionIdOf(payload.origin), failDetectionLog).pipe(
    logAndIgnoreFailure({
      label: "Couldn't mark a skipped unprompted turn's detection failed",
      context: { circleId: payload.circleId },
    }),
  );

const anchorInCircle = ({ anchor, circleId }: CircleAgentUnpromptedTurnPayload) =>
  Match.value(anchor).pipe(
    Match.tagsExhaustive({
      Thread: () => true,
      NewMessage: ({ teamId }) => teamId === circleId,
      Overlap: ({ homeTeamId }) => homeTeamId === circleId,
    }),
  );

const loadOriginDetection = (payload: CircleAgentUnpromptedTurnPayload) =>
  Effect.transposeMapOption(detectionIdOf(payload.origin), (detectionId) =>
    loadUnpromptedDetection({ detectionId, teamIds: detectionTeamIds(payload) }),
  );

const asOfNow = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

interface UnpromptedTurnOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
}

const replayPlan = Effect.fn("circleAgent.unprompted.replay")(function* ({
  turn,
  payload,
}: UnpromptedTurnOptions) {
  const unprompted = yield* CircleAgentUnpromptedSteps;

  const choice = Option.flatMap(turn.plan, (plan) => {
    const ending = endingFromPlan(plan);

    return ending._tag === "Chose" ? Option.some(ending.choice) : Option.none();
  });

  if (Option.isNone(choice)) return FAILED;

  const detection = yield* loadOriginDetection(payload);
  const context = yield* unprompted.loadContext({
    turn,
    payload,
    detection: Option.flatten(detection),
    acceptsImages: false,
    asOf: yield* asOfNow,
  });

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(FAILED),
    onSome: (loaded) =>
      unprompted
        .commit({ turn, payload, context: loaded, choice: choice.value })
        .pipe(Effect.map(settledFrom)),
  });
});

const settleUnpromptedTurn = Effect.fn("circleAgent.unprompted.settle")(function* ({
  turn,
  payload,
}: UnpromptedTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;
  const unprompted = yield* CircleAgentUnpromptedSteps;

  if (!anchorInCircle(payload)) return INVALID_ANCHOR;

  const postIds = Array.sort(anchorPostIds(payload.anchor), Order.string);

  yield* Effect.forEach(postIds, (postId) => holdCircleAgentUnpromptedLock(postId), {
    discard: true,
  });

  if (turn.status === "acting") return yield* replayPlan({ turn, payload });
  if (yield* steps.agentsPaused) return QUIET;

  const detection = yield* loadOriginDetection(payload);

  if (Option.exists(detection, Option.isNone)) return QUIET;

  const detected = Option.flatten(detection);
  const since = Option.match(detected, {
    onNone: () => turn.createdAt,
    onSome: ({ detectedAt }) => detectedAt,
  });

  if (yield* personTurnSince({ turnId: turn.id, postIds, since })) return SUPERSEDED;
  if (yield* openTurnOnPosts({ turnId: turn.id, postIds })) return QUIET;

  const resolution = yield* steps
    .resolveModel({
      organizationId: payload.organizationId,
      requester: Option.none(),
      pool: "first",
    })
    .pipe(
      Effect.map(Option.some),
      Effect.catchTag("CircleAgentModelUnavailableError", () =>
        Effect.succeed(Option.none<CircleAgentModelResolution>()),
      ),
    );

  if (Option.isNone(resolution)) return NO_MODEL;

  const context = yield* unprompted.loadContext({
    turn,
    payload,
    detection: detected,
    acceptsImages: routeAcceptsImages(resolution.value.primary),
    asOf: yield* asOfNow,
  });

  if (Option.isNone(context)) return QUIET;

  const { connections, actor } = yield* unprompted.loadConnections({
    organizationId: payload.organizationId,
    connectionMemberId: payload.connectionMemberId,
  });
  const modelTurn = yield* modelLoopTurn({
    turn: { id: turn.id, trigger: turn.trigger },
    context: context.value,
    resolution: resolution.value,
    connections,
    connectionActor: actor,
  });

  yield* Option.match(planForEnding(modelTurn.ending), {
    onNone: () => Effect.void,
    onSome: (plan) => persistPlan({ turnId: turn.id, plan }),
  });

  const outcome = yield* Match.value(modelTurn.ending).pipe(
    Match.tag("Chose", ({ choice }) =>
      unprompted.commit({ turn, payload, context: context.value, choice }),
    ),
    Match.tag("ModelFailed", () => Effect.succeed(committed(FAILED.outcome))),
    Match.tag("ModelUnavailable", () => Effect.succeed(committed(NO_MODEL.outcome))),
    Match.orElse(() => Effect.succeed(committed(QUIET.outcome))),
  );

  return modelSummary(outcome, modelTurn);
});

export const runCircleAgentUnpromptedTurn = Effect.fn("circleAgent.unpromptedTurn")(function* (
  payload: CircleAgentUnpromptedTurnPayload,
) {
  const unprompted = yield* CircleAgentUnpromptedSteps;

  const startedAt = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.unprompted_kind": payload.origin._tag,
    "circle_agent.circle_id": payload.circleId,
    "circle_agent.anchor": payload.anchor._tag,
  });

  const skipped = failOriginDetection(payload).pipe(Effect.as(Option.none<CircleAgentOutcome>()));

  if (!(yield* circleAgentProactiveEnabled)) return yield* skipped;
  if (!(yield* unprompted.agentEnabled(payload.organizationId))) return yield* skipped;

  const turn = yield* claimUnpromptedTurn(payload);

  if (turn.status === "completed") return Option.none<CircleAgentOutcome>();

  const summary = yield* settleUnpromptedTurn({ turn, payload }).pipe(
    Effect.scoped,
    Effect.catchTag("CircleAgentThreadBusyError", () => Effect.succeed(QUIET)),
  );

  yield* completeTurn({ turnId: turn.id, outcome: summary.outcome });
  yield* Effect.annotateCurrentSpan({ "circle_agent.outcome": summary.outcome });
  yield* recordUnpromptedTurnAnalytics({ turn, payload, summary, startedAt });

  return Option.some(summary.outcome);
});

export const failCircleAgentUnpromptedTurn = (payload: CircleAgentUnpromptedTurnPayload) =>
  completeTurn({
    turnId: unpromptedTurnIds(unpromptedJobKey(payload)).turnId,
    outcome: FAILED.outcome,
  }).pipe(Effect.asVoid);
