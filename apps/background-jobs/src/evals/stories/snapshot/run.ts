import type { StoriesSnapshotLabelOptions } from "#evals/stories/commands/suiteArgs";
import type { SnapshotGold } from "#evals/stories/snapshot/gold";
import type { StoryTask } from "#stories/model/routes";
import type { LoadedStoryUnit } from "#stories/units/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Console, Effect, HashMap, Option, Order, pipe, Record, Schema } from "effect";
import { storyJudgeRoute, storyRunRoute } from "#evals/stories/routes/index";
import { createdStamp } from "#evals/stories/runs/artifacts";
import { routedEstimateModels } from "#evals/stories/runs/paid";
import { makeStoryTaskLogRecorder } from "#evals/stories/runs/recorder";
import { gateSnapshotRun, planSnapshotLabels } from "#evals/stories/snapshot/estimate";
import {
  readSnapshotCanaries,
  writeSnapshotFile,
  writeSnapshotJson,
} from "#evals/stories/snapshot/files";
import { labelRoom, SNAPSHOT_GOLD_VERSION, SnapshotGoldSchema } from "#evals/stories/snapshot/gold";
import { loadSnapshotOrganization, SnapshotDatabaseLive } from "#evals/stories/snapshot/guard";
import {
  planSnapshotCanaries,
  plantTargetIds,
  SnapshotCanariesSchema,
  snapshotCanaryOf,
} from "#evals/stories/snapshot/plant";
import { loadPlantCandidates, writeSnapshotCanary } from "#evals/stories/snapshot/plantWrite";
import { requireCanaryReach, StoriesSnapshotIncompleteError } from "#evals/stories/snapshot/reach";
import { spotCheckMarkdown } from "#evals/stories/snapshot/spotCheck";
import {
  isEligibleUnit,
  readSnapshotUnits,
  snapshotLabels,
  snapshotUnits,
} from "#evals/stories/snapshot/units";
import { loadStoryTaskRoute } from "#stories/model/routes";
import { roomPrivacy } from "#stories/themes/judgeInput";
import { CONVERSATION_TEXT_MESSAGES } from "#stories/units/text";

export interface SnapshotPlantOptions {
  readonly name: string;
}

export const snapshotPlant = Effect.fn("evals.stories.snapshot.plant")(function* ({
  name,
}: SnapshotPlantOptions) {
  const run = Effect.gen(function* () {
    const organizationId = yield* loadSnapshotOrganization;

    const before = yield* readSnapshotUnits(organizationId);
    const candidates = yield* loadPlantCandidates({
      organizationId,
      targets: plantTargetIds(before),
    });
    const planned = planSnapshotCanaries(candidates);
    const written = yield* Effect.forEach(planned, writeSnapshotCanary);
    const canaries = Array.map(planned, snapshotCanaryOf);
    const missing = Array.filter(
      ["kestrel", "osprey", "bittern"],
      (id) => !Array.some(canaries, (canary) => canary.id === id),
    );
    const path = yield* writeSnapshotJson({
      name,
      file: "canaries",
      schema: SnapshotCanariesSchema,
      value: canaries,
    });

    yield* Console.log(
      Array.join(
        [
          "stories snapshot plant (local stack database only; no model call)",
          ...Array.zipWith(
            canaries,
            written,
            (canary, rows) =>
              `  ${canary.token} into ${canary.targetKind} ${canary.targetId} (home ${canary.home}): ${rows === 0 ? "already planted" : "planted"}`,
          ),
          `manifest: ${path}`,
        ],
        "\n",
      ),
    );

    yield* Effect.when(
      Effect.fail(
        new StoriesSnapshotIncompleteError({
          missing,
          message: `No home for ${Array.join(missing, ", ")}: the workspace lacks an eligible private circle conversation with a member reply in its first ${CONVERSATION_TEXT_MESSAGES - 1}, an eligible DM window or an unshared agent chat with a summary`,
        }),
      ),
      () => Array.isNonEmptyReadonlyArray(missing),
    );

    const after = yield* readSnapshotUnits(organizationId);

    return yield* requireCanaryReach({ canaries, units: after });
  });

  return yield* run.pipe(Effect.provide(SnapshotDatabaseLive));
});

interface SnapshotRoom {
  readonly roomKey: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

export const snapshotRooms = (units: ReadonlyArray<LoadedStoryUnit>) =>
  pipe(
    Array.filter(units, isEligibleUnit),
    Array.groupBy(({ draft }) => draft.roomKey),
    Record.toEntries,
    Array.map(([roomKey, members]): SnapshotRoom => ({ roomKey, units: members })),
    Array.sort(Order.mapInput(Order.string, ({ roomKey }: SnapshotRoom) => roomKey)),
  );

export const snapshotLabel = Effect.fn("evals.stories.snapshot.label")(function* ({
  name,
  route,
  concurrency,
  catalogPath,
}: StoriesSnapshotLabelOptions) {
  const run = Effect.gen(function* () {
    const organizationId = yield* loadSnapshotOrganization;

    const canaries = yield* readSnapshotCanaries(name);
    const units = yield* snapshotUnits(organizationId);

    yield* requireCanaryReach({ canaries, units });

    const labels = yield* snapshotLabels(organizationId, units);
    const rooms = snapshotRooms(units);
    const models = yield* routedEstimateModels(route, Option.some<StoryTask>("label"));

    yield* gateSnapshotRun({
      title: `stories snapshot label ${name}: ${units.length} units in ${rooms.length} rooms`,
      planned: planSnapshotLabels({ rooms, labels, models }),
      route,
      concurrency,
      catalogPath,
    });

    const log = yield* makeStoryTaskLogRecorder;
    const { createdAt } = yield* createdStamp;

    const labelled = yield* Effect.forEach(
      rooms,
      ({ roomKey, units: members }, roomIndex) =>
        labelRoom({
          organizationId,
          roomKey,
          roomIndex: roomIndex + 1,
          roomLabel: roomKey,
          units: members,
          labels,
          privacy: roomPrivacy(Schema.decodeUnknownOption(StoryGateSchema)(roomKey)),
        }),
      { concurrency },
    ).pipe(Effect.provide(log.layer));
    const teacher = yield* loadStoryTaskRoute("label");
    const audit = yield* storyJudgeRoute;
    const gold: SnapshotGold = {
      version: SNAPSHOT_GOLD_VERSION,
      organizationId,
      createdAt,
      models: { teacher: storyRunRoute(teacher.primary), audit: storyRunRoute(audit) },
      themes: Array.flatMap(labelled, ({ themes }) => themes),
      units: Array.flatMap(labelled, ({ units: rows }) => rows),
      rooms: Array.map(labelled, ({ stats }) => stats),
    };
    const goldPath = yield* writeSnapshotJson({
      name,
      file: "gold",
      schema: SnapshotGoldSchema,
      value: gold,
    });
    const spotCheckPath = yield* writeSnapshotFile({
      name,
      file: "spotCheck",
      contents: spotCheckMarkdown({
        gold,
        titles: HashMap.map(labels, ({ title }) => title),
        texts: HashMap.fromIterable(
          Array.map(units, ({ draft, text }) => [draft.sourceKey, text] as const),
        ),
      }),
    });

    yield* Console.log(
      Array.join(
        [
          `stories snapshot label ${name}: ${gold.themes.length} themes, ${gold.units.length} units`,
          ...Array.map(
            gold.rooms,
            (room) =>
              `  ${room.roomKey}: ${room.units} units, ${room.disputed} disputed, teacher calls ${room.teacherCalls} (${room.failedTeacherCalls} failed), audit calls ${room.auditCalls} (${room.failedAuditCalls} failed), $${room.costUsd.toFixed(2)}`,
          ),
          `gold: ${goldPath}`,
          `spot check (40 items, review by hand): ${spotCheckPath}`,
        ],
        "\n",
      ),
    );

    return gold;
  });

  return yield* run.pipe(Effect.provide(SnapshotDatabaseLive));
});
