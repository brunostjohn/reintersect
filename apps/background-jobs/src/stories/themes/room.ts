import type { DetectionRoom, DetectionUnit, StoryUnitMeta } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { loadCandidateStories } from "#stories/assign/candidates";
import { roomGateOf, whenAny } from "#stories/assign/rows";
import { loadCascadeUnits } from "#stories/assign/units";
import { roomNeighborhoods, STORY_DETECTION_SEMANTIC, STORY_KNN_NEIGHBORS } from "./edges.ts";
import { loadEdgeSignals } from "./features.ts";
import { makeSlicedPause } from "./slices.ts";

export const STORY_DETECTION_HORIZON = Duration.days(120);

export interface LoadDetectionRoomOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly rejudge: ReadonlyArray<string>;
}

export const storyDetectionLockId = (organizationId: string, roomKey: string) =>
  `stories-detect:${organizationId}:${roomKey}`;

export const roomAudience = (gate: Option.Option<StoryGate>) =>
  Option.match(gate, {
    onNone: (): StoryAudience => StoryAudience.Workspace(),
    onSome: (roomGate): StoryAudience => StoryAudience.Gated({ gate: roomGate }),
  });

export const roomCircleId = (gate: Option.Option<StoryGate>) =>
  pipe(
    Option.map(gate, parseStoryGate),
    Option.filter(ParsedStoryGate.$is("Circle")),
    Option.map(({ teamId }) => teamId),
  );

export const loadDetectionRoom = Effect.fn("stories.themes.room")(function* ({
  organizationId,
  roomKey,
  rejudge,
}: LoadDetectionRoomOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const gate = yield* roomGateOf(roomKey);
  const candidates = yield* loadCandidateStories({ organizationId, roomKey });
  const anchorKeys = pipe(
    candidates,
    Array.filter(({ state }) => state === "live"),
    Array.flatMap(({ activeUnitKeys }) => Array.fromIterable(activeUnitKeys)),
    HashSet.fromIterable,
    Array.fromIterable,
  );
  const pause = yield* makeSlicedPause;

  const rows = yield* db.storyUnit.findMany({
    where: {
      organizationId,
      roomKey,
      eligible: true,
      OR: [
        { lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_DETECTION_HORIZON)) } },
        { sourceKey: { in: anchorKeys } },
      ],
    },
    select: {
      sourceKey: true,
      kind: true,
      sourceId: true,
      verdictUnitCount: true,
      judgedAt: true,
    },
  });
  const unitKeys = Array.map(rows, ({ sourceKey }) => sourceKey);
  const postIds = Array.filterMap(rows, ({ kind, sourceId }) =>
    Option.liftPredicate(sourceId, () => kind === "conversation"),
  );

  const signals = yield* loadEdgeSignals({ organizationId, roomKey, unitKeys });
  const cascadeUnits = yield* loadCascadeUnits({ organizationId, roomKey, unitKeys });
  const { graph } = yield* roomNeighborhoods({
    signals,
    semantic: STORY_DETECTION_SEMANTIC,
    nearestCount: STORY_KNN_NEIGHBORS,
    pause,
  });
  const posts = yield* whenAny(
    postIds,
    db.teamMessageBoardPost.findMany({
      where: { id: { in: postIds } },
      select: { id: true, currentDecisionId: true, counts: { select: { commentCount: true } } },
    }),
  );

  const featuresByKey = HashMap.fromIterable(
    Array.map(signals.units, (features) => [features.unitKey, features] as const),
  );
  const judgements = HashMap.fromIterable(
    Array.filterMap(rows, ({ sourceKey, verdictUnitCount, judgedAt }) =>
      Option.map(
        Option.all({
          unitCount: Option.fromNullable(verdictUnitCount),
          judgedAt: Option.fromNullable(judgedAt),
        }),
        (judgement) => [sourceKey, judgement] as const,
      ),
    ),
  );
  const postsById = HashMap.fromIterable(Array.map(posts, (post) => [post.id, post] as const));
  const reopened = HashSet.fromIterable(rejudge);

  const units = Array.filterMap(cascadeUnits, (unit) =>
    Option.map(
      HashMap.get(featuresByKey, unit.unitKey),
      (features): DetectionUnit => ({
        unit,
        features,
        judgement: Option.filter(
          HashMap.get(judgements, unit.unitKey),
          () => !HashSet.has(reopened, unit.unitKey),
        ),
      }),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.detect.room": roomKey,
    "stories.detect.units": units.length,
    "stories.detect.candidates": candidates.length,
    "stories.detect.rejudge": HashSet.size(reopened),
  });

  return {
    roomKey,
    gate,
    candidates,
    units: HashMap.fromIterable(Array.map(units, (entry) => [entry.unit.unitKey, entry] as const)),
    meta: HashMap.fromIterable(
      Array.map(units, ({ unit }) => {
        const post = Option.filter(
          HashMap.get(postsById, unit.sourceId),
          () => unit.kind === "conversation",
        );

        return [
          unit.unitKey,
          {
            kind: unit.kind,
            hasDecision: Option.exists(post, ({ currentDecisionId }) => currentDecisionId !== null),
            replyCount: pipe(
              Option.flatMap(post, ({ counts }) => Option.fromNullable(counts)),
              Option.map(({ commentCount }) => commentCount),
              Option.getOrElse(() => 0),
            ),
            assigned:
              Array.isNonEmptyReadonlyArray(unit.memberships) &&
              !HashSet.has(reopened, unit.unitKey),
            startedAt: unit.startedAt,
            lastActivityAt: unit.lastActivityAt,
          } satisfies StoryUnitMeta,
        ] as const;
      }),
    ),
    graph,
  } satisfies DetectionRoom;
});
