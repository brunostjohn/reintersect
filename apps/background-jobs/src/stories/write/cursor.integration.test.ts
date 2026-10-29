import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { DateTime, Effect } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { advancePassCursor, settlePassCursor } from "#stories/write/cursor";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { loadStoryPasses, loadStoryPassFacts } from "#stories/write/passes";
import { NOW, passContext, passResult } from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";

const PRIVATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const CHANGED = new Date("2026-10-20T09:00:00.000Z");

const LATER = DateTime.unsafeMake("2026-10-22T09:00:00.000Z");

const EARLIER = DateTime.unsafeMake("2026-10-18T09:00:00.000Z");

const seedStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Launch",
      createdByKind: "agent",
    },
    select: { id: true },
  });

  yield* db.storySource.create({
    data: {
      storyId: story.id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation",
      sourceKey: "conv:cursor-private",
      ...gateColumns(PRIVATE),
      assignedBy: "machine",
      assignedRule: "cluster",
      state: "active",
      occurredAt: CHANGED,
      lastActivityAt: CHANGED,
      createdAt: CHANGED,
    },
  });

  return story.id;
});

describe("advancePassCursor", () => {
  it.effect(
    "stops a gate pass from running again once a pass covered its sources' last change",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const pass = StoryPass.Readers({ gates: [PRIVATE] });

        const before = yield* loadStoryPasses({ organizationId: REINTERSECT_ORG_ID, storyId });

        yield* advancePassCursor({ storyId, pass, throughAt: LATER });

        const after = yield* loadStoryPasses({ organizationId: REINTERSECT_ORG_ID, storyId });

        expect(before).toEqual([StoryPass.Audience(), pass]);
        expect(after).toEqual([StoryPass.Audience()]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never moves a cursor back and feeds it into each pass's evidence window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const storyId = yield* seedStory;

        yield* advancePassCursor({ storyId, pass: StoryPass.Audience(), throughAt: LATER });
        yield* advancePassCursor({ storyId, pass: StoryPass.Audience(), throughAt: EARLIER });

        const cursor = yield* db.storyPassCursor.findUniqueOrThrow({
          where: { storyId_gateKey: { storyId, gateKey: STORY_UNGATED_KEY } },
        });
        const facts = yield* loadStoryPassFacts({ organizationId: REINTERSECT_ORG_ID, storyId });

        expect(cursor.throughAt).toStrictEqual(DateTime.toDateUtc(LATER));
        expect(facts.revisions).toEqual([
          { gateKey: STORY_UNGATED_KEY, throughAt: DateTime.toDateUtc(LATER) },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

const resultWith = (storyId: string, outcome: StoryWriterOutcome) => ({
  ...passResult(passContext({ storyId }), []),
  outcome,
});

const cursorOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyPassCursor.findMany({ where: { storyId }, select: { throughAt: true } }),
  );

describe("settlePassCursor", () => {
  it.effect(
    "keeps a rejected or outcome-less pass's evidence window for the next pass",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;

        yield* settlePassCursor({
          result: resultWith(storyId, StoryWriterOutcome.Failed({ reason: "rejected" })),
          retrying: false,
        });
        yield* settlePassCursor({
          result: resultWith(storyId, StoryWriterOutcome.Failed({ reason: "noOutcome" })),
          retrying: false,
        });
        yield* settlePassCursor({
          result: resultWith(storyId, StoryWriterOutcome.NoChange({ reason: "nothing_new" })),
          retrying: true,
        });

        expect(yield* cursorOf(storyId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "moves a settled pass's cursor to 30 seconds before its gather, never to the clock after it",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;

        yield* settlePassCursor({
          result: resultWith(storyId, StoryWriterOutcome.NoChange({ reason: "nothing_new" })),
          retrying: false,
        });

        expect(yield* cursorOf(storyId)).toStrictEqual([
          { throughAt: DateTime.toDateUtc(DateTime.subtract(NOW, { seconds: 30 })) },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
