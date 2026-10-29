import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, pairStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, TestClock } from "effect";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { loadThreadCandidates } from "./candidates.ts";
import { STORY_THREAD_LOOKBACK } from "./contract.ts";

const NOW = Date.UTC(2026, 9, 28, 9);

const RECENT = new Date(NOW - Duration.toMillis(Duration.days(3)));

const STALE = new Date(NOW - Duration.toMillis(STORY_THREAD_LOOKBACK) - 1);

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const axis = (index: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (position) => (position === index ? 1 : 0));

const near = Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (position) => [1, 0.5][position] ?? 0);

interface UnitSeed {
  readonly sourceKey: string;
  readonly gate: string | null;
  readonly embedding: ReadonlyArray<number>;
  readonly lastActivityAt?: Date;
  readonly eligible?: boolean;
}

const seedUnits = Effect.fn("test.thread.seedUnits")(function* (units: ReadonlyArray<UnitSeed>) {
  const db = yield* PrismaService;

  yield* db.storyUnit.createMany({
    data: Array.map(units, ({ sourceKey, gate, embedding, lastActivityAt = RECENT, eligible }) => ({
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation" as const,
      sourceKey,
      sourceId: sourceKey,
      gateKey: gate ?? STORY_UNGATED_KEY,
      roomKey: gate ?? STORY_UNIT_WORKSPACE_ROOM,
      eligible: eligible ?? true,
      embedding: [...embedding],
      embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
      startedAt: lastActivityAt,
      lastActivityAt,
    })),
  });
});

describe("thread candidates", () => {
  it.effect(
    "scores only recent, eligible units the requester can read and drops weak matches",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* seedUnits([
          { sourceKey: "conv:open", gate: null, embedding: axis(0) },
          {
            sourceKey: "conv:all-hands",
            gate: circleStoryGate(ALL_HANDS_TEAM_ID),
            embedding: near,
          },
          {
            sourceKey: "conv:fabia-only",
            gate: circleStoryGate(FABIA_TEAM_ID),
            embedding: axis(0),
          },
          {
            sourceKey: "dm:bruno-austin",
            gate: pairStoryGate(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
            embedding: axis(0),
          },
          {
            sourceKey: "dm:fabia-austin",
            gate: pairStoryGate(AUSTIN_MEMBER_ID, FABIA_MEMBER_ID),
            embedding: axis(0),
          },
          { sourceKey: "conv:unrelated", gate: null, embedding: axis(1) },
          { sourceKey: "conv:stale", gate: null, embedding: axis(0), lastActivityAt: STALE },
          { sourceKey: "conv:ineligible", gate: null, embedding: axis(0), eligible: false },
        ]);

        const candidates = yield* loadThreadCandidates({ session: BRUNO, vector: axis(0) });

        expect(Array.map(candidates, ({ sourceKey }) => sourceKey)).toStrictEqual([
          "conv:open",
          "dm:bruno-austin",
          "conv:all-hands",
        ]);
        expect(candidates[2]?.cosine).toBeCloseTo(1 / Math.hypot(1, 0.5));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "finds nothing for a deactivated requester, even in ungated rooms",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* seedUnits([{ sourceKey: "conv:open", gate: null, embedding: axis(0) }]);
        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* loadThreadCandidates({ session: BRUNO, vector: axis(0) })).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
