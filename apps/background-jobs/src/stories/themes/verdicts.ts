import type { StoryUnitVerdict } from "@reintersect/database/generatedClient";
import type { ApplyRule, CascadeUnit, WindowSignal } from "#stories/assign/types";
import type { ThemeJudgeClusterResult } from "#stories/themes/judgeSchemas";
import type { ClusterOutcome, DetectionCluster, DetectionRoom, StoryProposal } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { applyCascade } from "#stories/assign/apply";
import { urgencyOf } from "#stories/assign/decide";
import { ThemeJudgeSplit, ThemeJudgeVerdict } from "#stories/themes/judgeSchemas";
import { creationFrom } from "./creations.ts";
import { joinedProposal } from "./proposals.ts";
import { ClusterMatch } from "./types.ts";

export const EMPTY_CLUSTER_OUTCOME: ClusterOutcome = {
  joined: 0,
  absorbed: 0,
  oneOff: 0,
  smallTalk: 0,
  creations: [],
  windowSignals: [],
};

export const addClusterOutcomes = (left: ClusterOutcome, right: ClusterOutcome) => ({
  joined: left.joined + right.joined,
  absorbed: left.absorbed + right.absorbed,
  oneOff: left.oneOff + right.oneOff,
  smallTalk: left.smallTalk + right.smallTalk,
  creations: Array.appendAll(left.creations, right.creations),
  windowSignals: Array.appendAll(left.windowSignals, right.windowSignals),
});

interface AddableOptions {
  readonly room: DetectionRoom;
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

interface PlaceUnitsOptions extends AddableOptions {
  readonly organizationId: string;
  readonly rule: ApplyRule;
  readonly score: number;
}

interface Placement {
  readonly units: ReadonlyArray<CascadeUnit>;
  readonly decisionStoryIds: ReadonlyArray<string>;
}

export interface MarkJudgedOptions {
  readonly organizationId: string;
  readonly unitKeys: ReadonlyArray<string>;
  readonly verdict: Option.Option<StoryUnitVerdict>;
  readonly unitCount: number;
  readonly judgedAt: Date;
}

export interface ApplyMatchedClusterOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly cluster: DetectionCluster;
  readonly match: ClusterMatch;
}

export interface JoinCreationOptions extends AddableOptions {
  readonly organizationId: string;
  readonly score: number;
}

export interface ApplyJudgedClusterOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly cluster: DetectionCluster;
  readonly result: ThemeJudgeClusterResult;
  readonly proposals: ReadonlyArray<StoryProposal>;
  readonly judgedAt: Date;
}

const freeUnits = (room: DetectionRoom, unitKeys: ReadonlyArray<string>) =>
  Array.filterMap(unitKeys, (unitKey) =>
    pipe(
      HashMap.get(room.units, unitKey),
      Option.map(({ unit }) => unit),
      Option.filter(() => !Option.exists(HashMap.get(room.meta, unitKey), (meta) => meta.assigned)),
    ),
  );

const addableTo = ({ room, storyId, units }: AddableOptions) => {
  const removed = Option.match(
    Array.findFirst(room.candidates, (story) => story.storyId === storyId),
    { onNone: () => HashSet.empty<string>(), onSome: ({ removedUnitKeys }) => removedUnitKeys },
  );

  return Array.filter(units, ({ unitKey }) => !HashSet.has(removed, unitKey));
};

const place = ({
  organizationId,
  room,
  storyId,
  units: offered,
  rule,
  score,
}: PlaceUnitsOptions) => {
  const units = addableTo({ room, storyId, units: offered });

  return Effect.if(Array.isNonEmptyReadonlyArray(units), {
    onTrue: () =>
      Effect.map(
        applyCascade({
          organizationId,
          assignments: Array.map(units, (unit) => ({ unit, storyId, rule, score })),
          refreshed: [],
          gone: [],
        }),
        ({ decisionStoryIds }): Placement => ({ units, decisionStoryIds }),
      ),
    onFalse: () => Effect.succeed<Placement>({ units, decisionStoryIds: [] }),
  });
};

export const markJudged = Effect.fn("stories.themes.markJudged")(function* ({
  organizationId,
  unitKeys,
  verdict,
  unitCount,
  judgedAt,
}: MarkJudgedOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(unitKeys)) return 0;

  const { count } = yield* db.storyUnit.updateMany({
    where: { organizationId, sourceKey: { in: [...unitKeys] } },
    data: { verdict: Option.getOrNull(verdict), verdictUnitCount: unitCount, judgedAt },
  });

  return count;
});

const placedOutcome = (patch: Partial<ClusterOutcome>) => ({ ...EMPTY_CLUSTER_OUTCOME, ...patch });

const placedCount = (placed: ReadonlyArray<CascadeUnit>) =>
  Array.isNonEmptyReadonlyArray(placed) ? 1 : 0;

const decisionSignals = ({ decisionStoryIds }: Placement) =>
  Array.map(decisionStoryIds, (storyId): WindowSignal => ({ storyId, urgency: "urgent" }));

const joinedOutcome = (storyId: string, placement: Placement) =>
  placedOutcome({
    joined: placedCount(placement.units),
    windowSignals: [
      ...Array.map(
        placement.units,
        (unit): WindowSignal => ({ storyId, urgency: urgencyOf(unit) }),
      ),
      ...decisionSignals(placement),
    ],
  });

const absorbedOutcome = (placement: Placement) =>
  placedOutcome({
    absorbed: placedCount(placement.units),
    windowSignals: decisionSignals(placement),
  });

export const joinCreation = (options: JoinCreationOptions) =>
  Effect.map(place({ ...options, rule: "judge" }), (placement) =>
    joinedOutcome(options.storyId, placement),
  );

const isIdle = (outcome: ClusterOutcome) =>
  outcome.joined + outcome.absorbed + outcome.oneOff + outcome.smallTalk === 0 &&
  !Array.isNonEmptyReadonlyArray(outcome.creations);

export const applyMatchedCluster = Effect.fn("stories.themes.applyMatch")(function* ({
  organizationId,
  room,
  cluster,
  match,
}: ApplyMatchedClusterOptions) {
  const units = freeUnits(room, cluster.unitKeys);

  return yield* ClusterMatch.$match(match, {
    Join: ({ storyId, score }) =>
      Effect.map(
        place({ organizationId, room, storyId, units, rule: "cluster", score }),
        (placement) => joinedOutcome(storyId, placement),
      ),
    Absorb: ({ storyId, score }) =>
      Effect.map(
        place({ organizationId, room, storyId, units, rule: "cluster", score }),
        absorbedOutcome,
      ),
    Judge: () => Effect.succeed(EMPTY_CLUSTER_OUTCOME),
  });
});

export const applyJudgedCluster = Effect.fn("stories.themes.applyJudged")(function* ({
  organizationId,
  room,
  cluster,
  result,
  proposals,
  judgedAt,
}: ApplyJudgedClusterOptions) {
  const outliers = HashSet.fromIterable(result.outlierIds);
  const free = freeUnits(room, cluster.unitKeys);
  const kept = Array.filter(free, ({ unitKey }) => !HashSet.has(outliers, unitKey));
  const score = result.confidence;
  const creation = (title: string, emoji: string | null, units: ReadonlyArray<CascadeUnit>) =>
    Option.toArray(
      Option.filter(
        creationFrom({ meta: room.meta, title, emoji, confidence: score, units }),
        () => result.thresholded,
      ),
    );
  const marked = (units: ReadonlyArray<CascadeUnit>, verdict: Option.Option<StoryUnitVerdict>) =>
    markJudged({
      organizationId,
      unitKeys: Array.map(units, ({ unitKey }) => unitKey),
      verdict,
      unitCount: cluster.unitKeys.length,
      judgedAt,
    });
  const byJudge = (storyId: string, units: ReadonlyArray<CascadeUnit>) =>
    place({ organizationId, room, storyId, units, rule: "judge", score });

  const splitOutcome = (split: ThemeJudgeSplit) => {
    const members = Array.filter(kept, ({ unitKey }) => Array.contains(split.unitIds, unitKey));

    return ThemeJudgeSplit.$match(split, {
      NewTheme: ({ title, emoji }) =>
        Effect.succeed(placedOutcome({ creations: creation(title, emoji, members) })),
      Absorbed: ({ storyId }) => Effect.map(byJudge(storyId, members), absorbedOutcome),
    });
  };

  const outcome = yield* ThemeJudgeVerdict.$match(result.verdict, {
    NewStory: ({ title, emoji }) =>
      Array.match(result.splits, {
        onEmpty: () => Effect.succeed(placedOutcome({ creations: creation(title, emoji, kept) })),
        onNonEmpty: (splits) =>
          Effect.map(
            Effect.forEach(splits, splitOutcome),
            Array.reduce(EMPTY_CLUSTER_OUTCOME, addClusterOutcomes),
          ),
      }),
    JoinsStory: ({ storyId }) =>
      Effect.if(result.thresholded, {
        onTrue: () =>
          Option.match(joinedProposal({ proposals, storyId, units: kept, confidence: score }), {
            onNone: () => joinCreation({ organizationId, room, storyId, units: kept, score }),
            onSome: (creations) => Effect.succeed(placedOutcome({ creations })),
          }),
        onFalse: () => Effect.succeed(EMPTY_CLUSTER_OUTCOME),
      }),
    Absorbed: ({ storyId }) =>
      Effect.if(result.thresholded, {
        onTrue: () => Effect.map(byJudge(storyId, kept), absorbedOutcome),
        onFalse: () => Effect.succeed(EMPTY_CLUSTER_OUTCOME),
      }),
    OneOff: () =>
      Effect.as(
        marked(kept, Option.some<StoryUnitVerdict>("oneOff")),
        placedOutcome({ oneOff: 1 }),
      ),
    SmallTalk: () =>
      Effect.as(
        marked(kept, Option.some<StoryUnitVerdict>("smallTalk")),
        placedOutcome({ smallTalk: 1 }),
      ),
  });

  yield* Effect.when(marked(free, Option.none<StoryUnitVerdict>()), () => isIdle(outcome));

  return outcome;
});
