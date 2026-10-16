import type { AppliedMessage } from "#circleChat/place/apply";
import type { LogRowsContext } from "#circleChat/place/logRows";
import type {
  CircleScope,
  PipelineRun,
  PlacementFollowUps,
  PlacementPassResult,
  PlacementSkipReason,
  RunPlacementPassOptions,
  ShadowRun,
  StructuringMessage,
} from "#circleChat/types";
import { Array, Clock, Effect, Either, HashSet, Option } from "effect";
import { linkActsOf, writeMessageActLog } from "#circleChat/actLog";
import { structuringSettings } from "#circleChat/config";
import { loadContext, loadTargets } from "#circleChat/load/request";
import { structuringCtx } from "#circleChat/place/actor";
import { captureConversationsStarted } from "#circleChat/place/analytics";
import { applyPlacements } from "#circleChat/place/apply";
import { openCircle, withCircleLock } from "#circleChat/place/circle";
import { NO_FOLLOW_UPS, placementFollowUps } from "#circleChat/place/followUps";
import { annotatePlacementLatency } from "#circleChat/place/latency";
import { loadLoggedDecisions, writePlacementLogRows } from "#circleChat/place/log";
import { reasonRows, runRows, SOURCE_EXCLUDED, shadowRows } from "#circleChat/place/logRows";
import { runPlacementPipelines } from "#circleChat/place/pipelines";
import {
  movesOf,
  planDecisions,
  resumedRun,
  titleHintsOf,
  unsettledIds,
} from "#circleChat/place/plan";
import { placementInputSnapshot, writePlacementInputs } from "#circleChat/place/snapshot";
import { mayPromise, writePromiseActLog } from "#circleChat/promiseActs";
import { assignPromiseActs } from "#circleChat/route/config";
import { structuringUltrafast } from "#circleChat/route/ultrafast";

const skipped = (
  reason: PlacementSkipReason,
  followUps: PlacementFollowUps = NO_FOLLOW_UPS,
): PlacementPassResult => ({ _tag: "Skipped", reason, followUps });

const logTargets = (rows: ReadonlyArray<StructuringMessage>) =>
  Array.map(rows, ({ message, filing }) => ({ messageId: message.id, filing }));

interface PlaceTargetsOptions extends Required<RunPlacementPassOptions> {
  readonly circle: CircleScope;
}

const placeTargets = Effect.fn("circleChat.place.targets")(function* ({
  circle,
  requestKey,
  pass,
  targetIds,
}: PlaceTargetsOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const scope = { circle, requestKey, pass, targetIds, nowMs, sources: settings.sources };
  const ultrafastServed = Effect.if(pass === "place", {
    onTrue: () => structuringUltrafast(circle.organizationId),
    onFalse: () => Effect.succeed(false),
  });
  const [loaded, logged, ultrafast, promiseActsAsked] = yield* Effect.all(
    [loadTargets(scope), loadLoggedDecisions(requestKey), ultrafastServed, assignPromiseActs],
    { concurrency: 4 },
  );
  const loggedIds = HashSet.fromIterable(Array.map(logged, ({ messageId }) => messageId));
  const resuming = Array.isNonEmptyReadonlyArray(logged);
  const targets = resuming
    ? Array.filter(loaded.targets, ({ message }) => HashSet.has(loggedIds, message.id))
    : loaded.targets;
  const remaining = loaded.remaining || targets.length < loaded.targets.length;
  const logContext = (rows: ReadonlyArray<StructuringMessage>, cards: LogRowsContext["cards"]) => ({
    teamId: circle.teamId,
    requestKey,
    pass,
    cards,
    targets: logTargets(rows),
  });

  yield* writePlacementLogRows(
    reasonRows(logContext(loaded.excluded, []), {
      pipeline: settings.primary,
      outcome: "logged",
      fallbackReason: SOURCE_EXCLUDED,
    }),
  );

  if (!Array.isNonEmptyReadonlyArray(targets)) {
    return skipped("no_targets", { ...NO_FOLLOW_UPS, continuePlacement: remaining });
  }

  const { request, people, statuses, privacy } = yield* loadContext({ ...scope, targets });
  const loadedAtMs = yield* Clock.currentTimeMillis;
  const pipelines = resuming
    ? {
        primary: resumedRun({ pipeline: settings.primary, decisions: logged }),
        shadow: Option.none<ShadowRun>(),
      }
    : yield* runPlacementPipelines({
        circle,
        pass,
        request,
        people,
        statuses,
        privacy,
        settings,
        ultrafast,
        promiseActs: promiseActsAsked,
      });
  const { primary }: { readonly primary: PipelineRun } = pipelines;
  const modelledAtMs = yield* Clock.currentTimeMillis;
  const decisions = planDecisions({ run: primary, request, nowMs });
  const context = logContext(targets, request.cards);
  const promiseActs = primary.trace.promiseActs ?? [];

  yield* Effect.all(
    [
      writePlacementInputs({
        snapshot: placementInputSnapshot(circle.teamId, request),
        rows: [
          ...runRows({ context, run: primary, role: "primary", decisions }),
          ...Option.match(pipelines.shadow, {
            onNone: () => [],
            onSome: (shadow) => shadowRows(context, shadow),
          }),
        ],
      }).pipe(Effect.when(() => !resuming)),
      writeMessageActLog({
        teamId: circle.teamId,
        path: "link",
        acts: linkActsOf(primary, pipelines.shadow),
      }),
      writePromiseActLog({ teamId: circle.teamId, answers: promiseActs }),
    ],
    { concurrency: 3, discard: true },
  );

  const moves = Array.filterMap(movesOf({ run: primary, decisions }), (move) =>
    Option.map(
      Array.findFirst(targets, ({ message }) => message.id === move.messageId),
      ({ postId, filing }) => ({ ...move, expected: { postId, filing } }),
    ),
  );
  const followUpsFor = (settled: ReadonlyArray<AppliedMessage>) => ({
    ...placementFollowUps({
      pass,
      applied: settled,
      unsettledIds: unsettledIds({
        run: primary,
        targetIds: Array.map(targets, ({ message }) => message.id),
      }),
      remaining,
    }),
    promises: promiseActsAsked ? Array.some(promiseActs, mayPromise) : true,
  });

  if (settings.visibility === "shadow" || !Array.isNonEmptyReadonlyArray(moves)) {
    yield* annotatePlacementLatency({
      targets,
      startedAtMs: nowMs,
      loadedAtMs,
      modelledAtMs,
      appliedAtMs: modelledAtMs,
    });

    return {
      _tag: "Placed",
      appliedIds: [],
      createdConversationIds: [],
      followUps: followUpsFor([]),
    } satisfies PlacementPassResult;
  }

  const ctx = yield* structuringCtx({ circle, targets });
  const applied = yield* applyPlacements({
    teamId: circle.teamId,
    requestKey,
    moves,
    titleHints: titleHintsOf(primary),
    ctx,
  });

  yield* annotatePlacementLatency({
    targets,
    startedAtMs: nowMs,
    loadedAtMs,
    modelledAtMs,
    appliedAtMs: yield* Clock.currentTimeMillis,
  });
  yield* captureConversationsStarted({
    circle,
    pass,
    pipeline: primary.pipeline,
    createdPostIds: applied.createdPostIds,
    applied: applied.messages,
    targets,
  });

  return {
    _tag: "Placed",
    appliedIds: Array.filterMap(applied.messages, ({ messageId, outcome }) =>
      Option.liftPredicate(messageId, () => outcome === "applied"),
    ),
    createdConversationIds: applied.createdPostIds,
    followUps: followUpsFor(applied.messages),
  } satisfies PlacementPassResult;
});

export const runPlacementPass = Effect.fn("circleChat.place.run")(function* ({
  teamId,
  requestKey,
  pass,
  targetIds = [],
}: RunPlacementPassOptions) {
  const outcome = yield* withCircleLock(
    teamId,
    Effect.gen(function* () {
      const opened = yield* openCircle(teamId);

      return yield* Either.match(opened, {
        onLeft: (reason) => Effect.succeed(skipped(reason)),
        onRight: (circle) => placeTargets({ circle, teamId, requestKey, pass, targetIds }),
      });
    }),
  );

  return Option.getOrElse(outcome, (): PlacementPassResult => ({ _tag: "Busy" }));
});
