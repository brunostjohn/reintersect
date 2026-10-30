import type { StepProgress } from "#chatImport/structure/types";
import { PrismaService } from "@reintersect/database";
import { Array, Cause, Clock, Duration, Effect, Option } from "effect";
import { isChatMode } from "#chatImport/chatMode";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { markStructureCompleted, runImportFollowUps } from "#chatImport/structure/complete";
import {
  STRUCTURE_CIRCLE_LANES,
  STRUCTURE_FAILED_STEP_DELAY,
  STRUCTURE_OUTAGE_MAX_HOLDS,
} from "#chatImport/structure/constants";
import { holdFailedLane, runLane, settleLane } from "#chatImport/structure/lanes";
import { holdsForOutage, mergeLanes } from "#chatImport/structure/merge";
import { runWakes, unchanged } from "#chatImport/structure/phases";
import {
  activeCircles,
  circleIds,
  decodeStructureState,
  encodeStructureState,
  wakeBatch,
  withoutWakes,
} from "#chatImport/structure/state";

const structureRequestKey = (importId: string, step: number) =>
  `chat-import-structure:${importId}:${step}`;

export interface StructureStepOptions {
  readonly importId: string;
  readonly step: number;
}

interface SaveProgressOptions extends StructureStepOptions {
  readonly progress: StepProgress;
}

const saveProgress = Effect.fn("chatImport.structure.saveProgress")(function* ({
  importId,
  step,
  progress,
}: SaveProgressOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const saved = yield* db.$transaction(
    Effect.gen(function* () {
      const advanced = yield* db.chatImport.updateMany({
        where: {
          id: importId,
          structureStep: step,
          structureStatus: { in: ["queued", "running"] },
        },
        data: {
          structureStatus: "running",
          structureStep: step + 1,
          structureSpentUsd: { increment: progress.costUsd },
          structureMessagesDone: { increment: progress.messages },
          structureConversations: { increment: progress.conversations },
        },
      });

      if (advanced.count === 0) return false;

      yield* db.chatImportPrivate.update({
        where: { importId },
        data: { structureState: encodeStructureState(progress.state) },
      });

      return true;
    }),
  );

  if (!saved) return false;

  yield* scheduling.structure({
    importId,
    step: step + 1,
    ...(progress.delayMs > 0 ? { delayMs: progress.delayMs } : {}),
  });

  return true;
});

const loadStructureRun = Effect.fn("chatImport.structure.loadRun")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const db = yield* PrismaService;

  const row = yield* db.chatImport.findUnique({
    where: { id: importId },
    include: { private: { select: { structureState: true } } },
  });

  return Option.flatMap(Option.fromNullable(row), ({ private: secrets, ...chatImport }) =>
    Option.map(
      Option.filter(
        decodeStructureState(secrets?.structureState),
        () =>
          isChatMode(chatImport) &&
          (chatImport.status === "active" || chatImport.status === "completed") &&
          (chatImport.structureStatus === "queued" || chatImport.structureStatus === "running") &&
          chatImport.structureStep === step,
      ),
      (state) => ({ chatImport, state }),
    ),
  );
});

export const runStructureStep = Effect.fn("chatImport.structure.step")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.structure.step": step,
  });

  const run = yield* loadStructureRun({ importId, step });

  if (Option.isNone(run)) return "stale" as const;

  const { chatImport, state } = run.value;
  const lanes = activeCircles(state);

  if (!Array.isNonEmptyReadonlyArray(lanes)) {
    if (!Array.isNonEmptyReadonlyArray(state.wakes)) {
      yield* runImportFollowUps({ chatImport, circles: circleIds(state) });
      yield* markStructureCompleted({ chatImport, step, circles: circleIds(state), nowMs });

      return "completed" as const;
    }

    yield* Effect.annotateCurrentSpan({ "chat_import.structure.wakes": state.wakes.length });
    yield* saveProgress({
      importId,
      step,
      progress: yield* runWakes({ state, requestKey: structureRequestKey(importId, step), nowMs }),
    });

    return "advanced" as const;
  }

  yield* Effect.annotateCurrentSpan({ "chat_import.structure.lanes": lanes.length });

  const runs = yield* Effect.forEach(lanes, (circle) => runLane({ importId, state, circle }), {
    concurrency: STRUCTURE_CIRCLE_LANES,
  });
  const outage = holdsForOutage(state, runs);

  yield* Effect.annotateCurrentSpan({ "chat_import.structure.outage": outage });
  yield* Effect.logWarning("Every chat import structure lane that tried to work failed", {
    importId,
    step,
    lanes: runs.length,
  }).pipe(Effect.when(() => outage));

  const settled = yield* Effect.forEach(runs, (laneRun) =>
    settleLane({ importId, state, run: laneRun, outage }),
  );
  const defects = Array.flatMap(settled, (lane) => lane.defects);
  const progress = mergeLanes(
    state,
    Array.map(settled, ({ result }) => result),
  );
  const outageCapped =
    state.outageHolds < STRUCTURE_OUTAGE_MAX_HOLDS &&
    progress.state.outageHolds >= STRUCTURE_OUTAGE_MAX_HOLDS;

  yield* Effect.logWarning("Chat import structure outage hold ran out; failures count again", {
    importId,
    step,
    holds: progress.state.outageHolds,
  }).pipe(Effect.when(() => outageCapped));
  yield* saveProgress({ importId, step, progress });
  yield* Array.match(defects, {
    onEmpty: () => Effect.void,
    onNonEmpty: ([first, ...rest]) =>
      Effect.failCause(Array.reduce(rest, first, (all, cause) => Cause.parallel(all, cause))),
  });

  return "advanced" as const;
});

export const skipFailedStructureStep = Effect.fn("chatImport.structure.skipFailedStep")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const run = yield* loadStructureRun({ importId, step });

  if (Option.isNone(run)) return false;

  const { chatImport, state } = run.value;
  const lanes = activeCircles(state);

  if (!(Array.isNonEmptyReadonlyArray(lanes) || Array.isNonEmptyReadonlyArray(state.wakes))) {
    return yield* markStructureCompleted({ chatImport, step, circles: circleIds(state), nowMs });
  }

  const held = Effect.forEach(lanes, (circle) => holdFailedLane({ importId, state, circle }));
  const next = yield* Effect.if(Array.isNonEmptyReadonlyArray(lanes), {
    onTrue: () => Effect.map(held, (results) => mergeLanes(state, results).state),
    onFalse: () => Effect.succeed(withoutWakes(state, wakeBatch(state))),
  });

  return yield* saveProgress({
    importId,
    step,
    progress: unchanged(next, Duration.toMillis(STRUCTURE_FAILED_STEP_DELAY)),
  });
});
