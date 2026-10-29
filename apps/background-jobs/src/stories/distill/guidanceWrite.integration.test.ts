import type { DistillSteer, DistillStory, GuidancePlan } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY, StoryAudience } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Effect, Exit, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { StoryDistillConflictError } from "./errors.ts";
import { writeGuidancePlan } from "./guidanceWrite.ts";

const STORY_ID = "distill-guidance-write";

const STEER_ID = "distill-guidance-write-steer";

const READ_AT = new Date("2026-10-21T00:00:00.000Z");

const EARLIER_READ_AT = new Date("2026-10-20T12:00:00.000Z");

const story: DistillStory = {
  organizationId: REINTERSECT_ORG_ID,
  storyId: STORY_ID,
  audience: StoryAudience.Workspace(),
  title: "Team changes",
  circleId: Option.none(),
};

const steer: DistillSteer = {
  id: STEER_ID,
  key: "s1",
  kind: "edit",
  name: "Fabia",
  region: Option.none(),
  instruction: Option.none(),
  before: Option.some("Dana stays."),
  after: Option.some("Dana leaves in March."),
  at: DateTime.unsafeMake("2026-10-20T00:00:00.000Z"),
};

const plan: GuidancePlan = {
  adds: [
    {
      kind: "fact",
      text: "Dana leaves in March.",
      steerIds: [STEER_ID],
      assertedAt: Option.some(steer.at),
    },
  ],
  updates: [],
  retires: [],
  memoryFacts: [],
};

const seedSteer = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory(STORY_ID);
  yield* db.storySteer.create({
    data: {
      id: STEER_ID,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit",
      memberId: FABIA_MEMBER_ID,
      beforeText: "Dana stays.",
      afterText: "Dana leaves in March.",
      createdAt: DateTime.toDateUtc(steer.at),
    },
  });
});

const sheet = Effect.flatMap(PrismaService, (db) =>
  Effect.all({
    lines: db.storyGuidance.findMany({
      where: { storyId: STORY_ID },
      select: { text: true, gateKey: true },
    }),
    steer: db.storySteer.findUniqueOrThrow({
      where: { id: STEER_ID },
      select: { distilledAt: true },
    }),
  }),
);

describe("writeGuidancePlan", () => {
  it.effect(
    "writes the line and stamps the steer that still sits under the distilled gate",
    () =>
      Effect.gen(function* () {
        yield* seedSteer;

        const written = yield* writeGuidancePlan({ story, gate: null, plan, steers: [steer] });
        const { lines, steer: stamped } = yield* sheet;

        expect(written.steersDistilled).toBe(1);
        expect(lines).toStrictEqual([
          { text: "Dana leaves in March.", gateKey: STORY_UNGATED_KEY },
        ]);
        expect(stamped.distilledAt).not.toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "rewrites and retires only the lines still standing as the plan read them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSteer;
        yield* db.storyGuidance.createMany({
          data: Array.map(["kept", "moved", "retired"], (key) => ({
            id: `${STORY_ID}-${key}`,
            storyId: STORY_ID,
            organizationId: REINTERSECT_ORG_ID,
            kind: "fact" as const,
            text: `Line ${key}.`,
            authorKind: "agent" as const,
            status: "active" as const,
            updatedAt: READ_AT,
          })),
        });

        const written = yield* writeGuidancePlan({
          story,
          gate: null,
          steers: [steer],
          plan: {
            adds: [],
            updates: [
              {
                id: `${STORY_ID}-kept`,
                text: "Dana leaves in March.",
                steerIds: [STEER_ID],
                assertedAt: Option.some(steer.at),
                expectedUpdatedAt: READ_AT,
                contradictedBy: Option.none(),
              },
              {
                id: `${STORY_ID}-moved`,
                text: "Dana leaves in April.",
                steerIds: [],
                assertedAt: Option.none(),
                expectedUpdatedAt: EARLIER_READ_AT,
                contradictedBy: Option.none(),
              },
            ],
            retires: [
              { id: `${STORY_ID}-retired`, reason: "superseded", expectedUpdatedAt: READ_AT },
            ],
            memoryFacts: [],
          },
        });
        const lines = yield* db.storyGuidance.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, text: true, steerIds: true, status: true, retiredReason: true },
        });
        const stamped = yield* db.storySteer.findUniqueOrThrow({
          where: { id: STEER_ID },
          select: { guidanceIds: true },
        });

        expect(written).toStrictEqual({
          added: 0,
          updatedIds: [`${STORY_ID}-kept`],
          retiredIds: [`${STORY_ID}-retired`],
          steersDistilled: 1,
        });
        expect(lines).toStrictEqual([
          {
            id: `${STORY_ID}-kept`,
            text: "Dana leaves in March.",
            steerIds: [STEER_ID],
            status: "active",
            retiredReason: null,
          },
          {
            id: `${STORY_ID}-moved`,
            text: "Line moved.",
            steerIds: [],
            status: "active",
            retiredReason: null,
          },
          {
            id: `${STORY_ID}-retired`,
            text: "Line retired.",
            steerIds: [],
            status: "retired",
            retiredReason: "superseded",
          },
        ]);
        expect(stamped.guidanceIds).toStrictEqual([`${STORY_ID}-kept`]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "rolls back when regate narrowed the steer while the model was answering",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSteer;
        yield* db.storySteer.update({
          where: { id: STEER_ID },
          data: { gateKey: circleStoryGate("circle-leads") },
        });

        const exit = yield* Effect.exit(
          writeGuidancePlan({ story, gate: null, plan, steers: [steer] }),
        );
        const { lines, steer: untouched } = yield* sheet;

        expect(exit).toStrictEqual(
          Exit.fail(
            new StoryDistillConflictError({ storyId: STORY_ID, gateKey: STORY_UNGATED_KEY }),
          ),
        );
        expect(lines).toStrictEqual([]);
        expect(untouched.distilledAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
