import type { StructureCard, StructureCircle, StructureState } from "#chatImport/structure/state";
import type { LaneResult, LaneRun, SettledLane } from "#chatImport/structure/types";
import { Array, Cause, Effect, Exit, Option } from "effect";
import { STRUCTURE_LANE_ATTEMPTS } from "#chatImport/structure/constants";
import { laneResult, withOutcome } from "#chatImport/structure/merge";
import { abandonBackfillPass, abandonLoggedPass } from "#chatImport/structure/pass";
import { runCards, runPlace } from "#chatImport/structure/phases";
import { cardBatch, weekWindow } from "#chatImport/structure/state";
import { isRouteUnavailable } from "#circleChat/route/errors";

export const structureLaneKey = (
  importId: string,
  { teamId, batch }: Pick<StructureCircle, "teamId" | "batch">,
) => `chat-import-structure:${importId}:${teamId}:${batch}`;

export interface RunLaneOptions {
  readonly importId: string;
  readonly state: StructureState;
  readonly circle: StructureCircle;
}

const laneBatch = (state: StructureState, circle: StructureCircle) =>
  circle.phase === "cards" ? cardBatch(state, circle.teamId) : [];

interface LogLaneFailureOptions {
  readonly importId: string;
  readonly circle: StructureCircle;
  readonly stage: "work" | "give_up";
  readonly cause: Cause.Cause<unknown>;
}

const logLaneFailure = ({ importId, circle, stage, cause }: LogLaneFailureOptions) => {
  const details = {
    importId,
    teamId: circle.teamId,
    phase: circle.phase,
    batch: circle.batch,
    failures: circle.failures,
    stage,
    cause: Cause.pretty(cause),
  };

  return Effect.if(Cause.isDie(cause), {
    onTrue: () => Effect.logError("A chat import structure lane crashed", details),
    onFalse: () => Effect.logWarning("A chat import structure lane failed", details),
  });
};

export const runLane = Effect.fn("chatImport.structure.lane")(function* ({
  importId,
  state,
  circle,
}: RunLaneOptions) {
  const requestKey = structureLaneKey(importId, circle);

  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.team_id": circle.teamId,
    "chat_import.structure.week": circle.week,
    "chat_import.structure.phase": circle.phase,
    "chat_import.structure.batch": circle.batch,
    "chat_import.structure.failures": circle.failures,
  });

  const place = runPlace({ importId, state, circle, requestKey }).pipe(
    Effect.map((result): LaneRun => ({ result, failure: Option.none() })),
    Effect.catchIf(isRouteUnavailable, (error) =>
      Effect.logWarning("A chat import structure lane waits for its model route", {
        importId,
        teamId: circle.teamId,
        provider: error.provider,
        task: error.task,
      }).pipe(
        Effect.as<LaneRun>({
          result: laneResult(circle, [{ _tag: "Deferred" }]),
          failure: Option.none(),
        }),
      ),
    ),
  );
  const work = Effect.if(circle.phase === "place", {
    onTrue: () => place,
    onFalse: () => runCards({ state, circle, requestKey }),
  });
  const run = Exit.match(yield* Effect.exit(work), {
    onSuccess: (done): LaneRun => done,
    onFailure: (cause): LaneRun =>
      Cause.isInterruptedOnly(cause)
        ? { result: laneResult(circle, [{ _tag: "Stalled" }]), failure: Option.none() }
        : {
            result: laneResult(circle, []),
            failure: Option.some({ cause, cards: laneBatch(state, circle) }),
          },
  });

  yield* Effect.transposeMapOption(run.failure, ({ cause }) =>
    logLaneFailure({ importId, circle, stage: "work", cause }),
  );
  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.outcomes": Array.map(run.result.outcomes, ({ _tag }) => _tag).join(","),
    "chat_import.structure.failed": Option.isSome(run.failure),
  });

  return run;
});

interface GiveUpLaneOptions {
  readonly importId: string;
  readonly state: StructureState;
  readonly result: LaneResult;
  readonly dropped: ReadonlyArray<StructureCard>;
  readonly untried: "mark" | "keep";
}

const giveUpLane = Effect.fn("chatImport.structure.giveUpLane")(function* ({
  importId,
  state,
  result,
  dropped,
  untried,
}: GiveUpLaneOptions) {
  const { circle } = result;
  const requestKey = structureLaneKey(importId, circle);
  const abandon = Effect.if(untried === "mark", {
    onTrue: () =>
      abandonBackfillPass({
        importId,
        teamId: circle.teamId,
        requestKey,
        ...weekWindow({ anchorAtMs: state.anchorAtMs, week: circle.week }),
      }),
    onFalse: () => abandonLoggedPass(requestKey),
  });
  const exit = yield* Effect.exit(abandon.pipe(Effect.when(() => circle.phase === "place")));

  if (Exit.isSuccess(exit)) {
    yield* Effect.logWarning("A chat import structure lane gave up its batch", {
      importId,
      teamId: circle.teamId,
      phase: circle.phase,
      batch: circle.batch,
      untried,
    });

    return {
      result: withOutcome(result, { _tag: "Abandoned", dropped }),
      defects: [],
    } satisfies SettledLane;
  }

  yield* logLaneFailure({ importId, circle, stage: "give_up", cause: exit.cause });

  return {
    result: withOutcome(result, { _tag: "Retrying", failures: circle.failures + 1 }),
    defects: Option.toArray(Cause.keepDefects(exit.cause)),
  } satisfies SettledLane;
});

export interface SettleLaneOptions {
  readonly importId: string;
  readonly state: StructureState;
  readonly run: LaneRun;
  readonly outage: boolean;
}

export const settleLane = Effect.fn("chatImport.structure.settleLane")(function* ({
  importId,
  state,
  run: { result, failure },
  outage,
}: SettleLaneOptions) {
  if (Option.isNone(failure)) return { result, defects: [] } satisfies SettledLane;

  const defects = Option.toArray(Cause.keepDefects(failure.value.cause));
  const failures = result.circle.failures + 1;

  if (outage) {
    return { result: withOutcome(result, { _tag: "Held" }), defects } satisfies SettledLane;
  }

  if (failures < STRUCTURE_LANE_ATTEMPTS) {
    return {
      result: withOutcome(result, { _tag: "Retrying", failures }),
      defects,
    } satisfies SettledLane;
  }

  const given = yield* giveUpLane({
    importId,
    state,
    result,
    dropped: failure.value.cards,
    untried: "mark",
  });

  return { result: given.result, defects: [...defects, ...given.defects] } satisfies SettledLane;
});

export const holdFailedLane = Effect.fn("chatImport.structure.holdFailedLane")(function* ({
  importId,
  state,
  circle,
}: RunLaneOptions) {
  const result = laneResult(circle, []);
  const failures = circle.failures + 1;

  if (failures < STRUCTURE_LANE_ATTEMPTS)
    return withOutcome(result, { _tag: "Retrying", failures });

  const given = yield* giveUpLane({
    importId,
    state,
    result,
    dropped: laneBatch(state, circle),
    untried: "keep",
  });

  return given.result;
});
