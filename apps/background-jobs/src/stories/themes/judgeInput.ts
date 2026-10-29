import type { CandidateStory } from "#stories/assign/types";
import type {
  ThemeJudgeCluster,
  ThemeJudgeStory,
  ThemeJudgeUnit,
} from "#stories/themes/judgeSchemas";
import type { DetectionCluster, DetectionRoom, StoryProposal } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  ParsedStoryGate,
  parseStoryGate,
  STORY_UNGATED_KEY,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Match, Option, Order, pipe, Record } from "effect";
import { loadJudgeStories, loadSourceLabels } from "#stories/assign/labels";
import { STORY_THEME_MAX_STORIES_PER_CLUSTER } from "#stories/themes/judgePrompt";
import { ThemeJudgeSteer } from "#stories/themes/judgeSchemas";
import { centroidCosine, clusterOverlap } from "./match.ts";
import { proposalCandidate, proposalJudgeStory } from "./proposals.ts";

const TOP_ENTITIES = 5;

const STEER_LABELS = 5;

const UNTITLED = "Untitled";

const STEER_KINDS = ["rename", "split", "merge"] as const;

export interface JudgedClusterEntry {
  readonly cluster: DetectionCluster;
  readonly judged: ThemeJudgeCluster;
}

export interface LoadThemeJudgeInputOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly clusters: ReadonlyArray<DetectionCluster>;
  readonly proposals: ReadonlyArray<StoryProposal>;
}

interface LoadStoryDetailsOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly gateKeys: ReadonlyArray<string>;
}

interface LoadDismissedTitlesOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
}

interface RankedStory {
  readonly storyId: string;
  readonly score: number;
}

const byScoreThenId = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (story: RankedStory) => story.score),
  Order.mapInput(Order.string, (story: RankedStory) => story.storyId),
);

const byCountThenKey = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ([, count]: readonly [string, number]) => count),
  Order.mapInput(Order.string, ([key]: readonly [string, number]) => key),
);

export const roomPrivacy = (gate: Option.Option<StoryGate>) =>
  Option.exists(gate, (roomGate) => !ParsedStoryGate.$is("Circle")(parseStoryGate(roomGate)));

export const judgeableStories = (room: DetectionRoom) =>
  Array.filter(room.candidates, ({ audience }) =>
    StoryAudience.$match(audience, {
      Workspace: () => true,
      Gated: ({ gate }) => Option.contains(room.gate, gate),
    }),
  );

export const nearestStoryIds = (
  cluster: DetectionCluster,
  stories: ReadonlyArray<CandidateStory>,
) =>
  pipe(
    stories,
    Array.map((story) => ({
      storyId: story.storyId,
      score: Math.max(
        clusterOverlap(cluster.unitKeys, story),
        centroidCosine(cluster.centroid, story),
      ),
    })),
    Array.sort(byScoreThenId),
    Array.take(STORY_THEME_MAX_STORIES_PER_CLUSTER),
    Array.map(({ storyId }) => storyId),
  );

const entityName = (entityKey: string) => entityKey.slice(entityKey.indexOf(":") + 1);

const topEntities = (entityKeys: ReadonlyArray<ReadonlyArray<string>>) =>
  pipe(
    Array.flatMap(entityKeys, (keys) => Array.dedupe(keys)),
    Array.groupBy((key) => key),
    Record.map((group) => group.length),
    Record.toEntries,
    Array.sort(byCountThenKey),
    Array.take(TOP_ENTITIES),
    Array.map(([key]) => entityName(key)),
  );

const loadStoryDetails = Effect.fn("stories.themes.judgeStoryDetails")(function* ({
  organizationId,
  storyIds,
  gateKeys,
}: LoadStoryDetailsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return [];

  return yield* db.story.findMany({
    where: { id: { in: Array.dedupe(storyIds) }, organizationId },
    select: {
      id: true,
      phase: true,
      steers: {
        where: { kind: { in: [...STEER_KINDS] }, gateKey: { in: [...gateKeys] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: STEER_LABELS,
        select: { kind: true, beforeText: true, relatedStoryId: true },
      },
    },
  });
});

const loadDismissedTitles = Effect.fn("stories.themes.dismissedTitles")(function* ({
  organizationId,
  storyIds,
}: LoadDismissedTitlesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return [];

  return yield* db.story.findMany({
    where: { id: { in: Array.dedupe(storyIds) }, organizationId },
    orderBy: { id: "asc" },
    select: { id: true, title: true },
  });
});

export const loadThemeJudgeInput = Effect.fn("stories.themes.judgeInput")(function* ({
  organizationId,
  room,
  clusters,
  proposals,
}: LoadThemeJudgeInputOptions) {
  const judgeable = judgeableStories(room);
  const gateKeys = [STORY_UNGATED_KEY, ...Option.toArray(room.gate)];
  const ranked = [
    ...judgeable,
    ...Array.map(proposals, (proposal) => proposalCandidate(room, proposal)),
  ];
  const nearest = Array.map(clusters, (cluster) => nearestStoryIds(cluster, ranked));
  const offered = HashSet.fromIterable(Array.flatten(nearest));
  const proposalIds = HashSet.fromIterable(Array.map(proposals, ({ storyId }) => storyId));
  const shown = Array.filter(proposals, ({ storyId }) => HashSet.has(offered, storyId));
  const storyIds = Array.filter(
    Array.dedupe(Array.flatten(nearest)),
    (storyId) => !HashSet.has(proposalIds, storyId),
  );
  const labelledUnits = [
    ...Array.filterMap(
      Array.flatMap(clusters, ({ unitKeys }) => unitKeys),
      (key) => Option.map(HashMap.get(room.units, key), ({ unit }) => unit),
    ),
    ...Array.flatMap(shown, ({ creation }) => creation.units),
  ];
  const candidatesById = HashMap.fromIterable(
    Array.map(judgeable, (story) => [story.storyId, story] as const),
  );

  const labels = yield* loadSourceLabels({
    organizationId,
    refs: Array.map(labelledUnits, (unit) => ({
      sourceKey: unit.unitKey,
      kind: unit.kind,
      id: unit.sourceId,
    })),
  });
  const basics = yield* loadJudgeStories({ organizationId, storyIds, gateKeys });
  const details = yield* loadStoryDetails({ organizationId, storyIds, gateKeys });
  const dismissed = yield* loadDismissedTitles({
    organizationId,
    storyIds: Array.filterMap(judgeable, ({ storyId, state }) =>
      Option.liftPredicate(storyId, () => state === "dismissed"),
    ),
  });

  const titles = HashMap.fromIterable(Array.map(basics, ({ id, title }) => [id, title] as const));
  const detailsById = HashMap.fromIterable(Array.map(details, (row) => [row.id, row] as const));
  const relatedTitle = (relatedStoryId: string | null) =>
    Option.flatMap(Option.fromNullable(relatedStoryId), (id) => HashMap.get(titles, id));

  const steersOf = (storyId: string) =>
    Option.match(HashMap.get(detailsById, storyId), {
      onNone: () => [],
      onSome: ({ steers }) =>
        Array.filterMap(
          steers,
          ({ kind, beforeText, relatedStoryId }): Option.Option<ThemeJudgeSteer> =>
            Match.value(kind).pipe(
              Match.when("rename", () =>
                Option.map(Option.fromNullable(beforeText), (from) =>
                  ThemeJudgeSteer.Renamed({ from }),
                ),
              ),
              Match.when("split", () =>
                Option.map(relatedTitle(relatedStoryId), (title) =>
                  ThemeJudgeSteer.SplitFrom({ title }),
                ),
              ),
              Match.orElse(() =>
                Option.map(relatedTitle(relatedStoryId), (title) =>
                  ThemeJudgeSteer.Merged({ title }),
                ),
              ),
            ),
        ),
    });

  const stories = Array.filterMap(basics, (story) =>
    Option.map(
      Option.all({
        candidate: HashMap.get(candidatesById, story.id),
        detail: HashMap.get(detailsById, story.id),
      }),
      ({ candidate, detail }): ThemeJudgeStory => ({
        id: story.id,
        title: story.title,
        emoji: story.emoji,
        now: story.now,
        phase: detail.phase,
        recentSourceTitles: story.recentSourceTitles,
        steers: steersOf(story.id),
        dismissed: candidate.state === "dismissed",
      }),
    ),
  );

  const unitOf = (unitKey: string) =>
    Option.map(HashMap.get(room.units, unitKey), ({ unit, features }): ThemeJudgeUnit => {
      const label = HashMap.get(labels, unitKey);

      return {
        id: unitKey,
        kind: unit.kind,
        title: Option.getOrElse(
          Option.map(label, ({ title }) => title),
          () => UNTITLED,
        ),
        line: Option.getOrElse(
          Option.flatMap(label, ({ line }) => line),
          () => "",
        ),
        startedAt: unit.startedAt,
        lastActivityAt: unit.lastActivityAt,
        circleName: Option.flatMap(label, ({ place }) => place),
        peopleCount: HashSet.size(HashSet.fromIterable(features.participantIds)),
      };
    });

  const entries = Array.filterMap(Array.zip(clusters, nearest), ([cluster, near]) =>
    Option.map(
      Option.liftPredicate(Array.filterMap(cluster.unitKeys, unitOf), Array.isNonEmptyArray),
      (units): JudgedClusterEntry => ({
        cluster,
        judged: {
          units,
          entities: topEntities(
            Array.filterMap(cluster.unitKeys, (key) =>
              Option.map(HashMap.get(room.units, key), ({ features }) => features.entityKeys),
            ),
          ),
          storyIds: near,
        },
      }),
    ),
  );

  return {
    entries,
    stories: [
      ...stories,
      ...Array.map(shown, (proposal) => proposalJudgeStory({ proposal, labels })),
    ],
    dismissed,
  };
});
