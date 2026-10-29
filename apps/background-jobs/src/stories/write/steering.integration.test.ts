import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  type Prisma,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Duration, Effect, Option } from "effect";
import { seedStory } from "#stories/assign/testFixtures";
import { loadStorySteering } from "#stories/write/steering";
import { StoryGuidanceOrigin } from "#stories/write/types";

const STEERING_TEST_TIMEOUT = { timeout: 60_000 };

const STORY_ID = "steering-story";

const PRIVATE = circleStoryGate("steering-private");

const NOW = DateTime.unsafeMake("2026-10-24T12:00:00.000Z");

const daysAgo = (days: number) => DateTime.toDate(DateTime.subtract(NOW, { days }));

const minutesAgo = (minutes: number) =>
  new Date(DateTime.toEpochMillis(NOW) - Duration.toMillis(Duration.minutes(minutes)));

const guidanceRow = (
  overrides: Partial<Prisma.StoryGuidanceCreateManyInput> & { readonly text: string },
): Prisma.StoryGuidanceCreateManyInput => ({
  storyId: STORY_ID,
  organizationId: REINTERSECT_ORG_ID,
  kind: "instruction",
  authorKind: "agent",
  createdAt: daysAgo(1),
  ...overrides,
});

const steerRow = (
  overrides: Partial<Prisma.StorySteerCreateManyInput> & { readonly id: string },
): Prisma.StorySteerCreateManyInput => ({
  storyId: STORY_ID,
  organizationId: REINTERSECT_ORG_ID,
  kind: "edit",
  memberId: FABIA_MEMBER_ID,
  createdAt: daysAgo(1),
  ...overrides,
});

const seedSteering = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory(STORY_ID);
  yield* db.storySteer.createMany({
    data: [
      steerRow({
        id: "steer-edit",
        blockId: "p1",
        beforeText: "Old line.",
        afterText: "New line.",
        createdAt: daysAgo(1),
      }),
      steerRow({
        id: "steer-deleted",
        memberId: BRUNO_MEMBER_ID,
        blockId: "p2",
        beforeText: "Beta ships first. QA is ready.",
        afterText: null,
        createdAt: daysAgo(5),
        distilledAt: daysAgo(4),
      }),
      steerRow({
        id: "steer-old-deletion",
        blockId: "p3",
        beforeText: "Too old to matter.",
        afterText: null,
        createdAt: daysAgo(40),
        distilledAt: daysAgo(39),
      }),
      steerRow({
        id: "steer-private",
        gateKey: PRIVATE,
        blockId: "s1",
        beforeText: "Private before.",
        afterText: "Private after.",
        createdAt: daysAgo(2),
      }),
      steerRow({
        id: "steer-highlight",
        kind: "highlight",
        instruction: "Say who decided.",
        createdAt: daysAgo(3),
        distilledAt: daysAgo(2),
      }),
    ],
  });
  yield* db.storyGuidance.createMany({
    data: [
      ...Array.makeBy(13, (index) =>
        guidanceRow({
          text: `Line ${index + 1}.`,
          steerIds: index === 12 ? ["steer-highlight"] : [],
          createdAt: minutesAgo(13 - index),
        }),
      ),
      guidanceRow({
        text: "Written by a person.",
        authorKind: "person",
        authorMemberId: BRUNO_MEMBER_ID,
        kind: "preference",
        createdAt: minutesAgo(60),
      }),
      guidanceRow({ text: "Retired line.", status: "retired", createdAt: minutesAgo(1) }),
      guidanceRow({
        text: "Private guidance.",
        gateKind: "circle",
        gateKey: PRIVATE,
        createdAt: minutesAgo(1),
      }),
    ],
  });
});

const load = (gates: ReadonlyArray<typeof PRIVATE>) =>
  loadStorySteering({ organizationId: REINTERSECT_ORG_ID, storyId: STORY_ID, gates, now: NOW });

describe("loadStorySteering", () => {
  it.effect(
    "keeps the newest twelve guidance lines and the recent edits the pass covers",
    () =>
      Effect.gen(function* () {
        yield* seedSteering;

        const steering = yield* load([]);

        expect(Array.map(steering.guidance, ({ text }) => text)).toEqual(
          Array.makeBy(12, (index) => `Line ${13 - index}.`),
        );
        expect(steering.guidance[0]?.origin).toEqual(
          StoryGuidanceOrigin.Steer({
            name: "Fabia Becaus",
            kind: "highlight",
            at: DateTime.unsafeFromDate(daysAgo(3)),
          }),
        );
        expect(
          Array.map(steering.edits, ({ name, blockId, before, after }) => ({
            name,
            blockId,
            before,
            after,
          })),
        ).toEqual([
          {
            name: "Fabia Becaus",
            blockId: Option.some("p1"),
            before: Option.some("Old line."),
            after: Option.some("New line."),
          },
          {
            name: "Bruno St John",
            blockId: Option.some("p2"),
            before: Option.some("Beta ships first. QA is ready."),
            after: Option.none(),
          },
        ]);
        expect(steering.deletedSentences).toEqual([
          { text: "Beta ships first.", at: DateTime.unsafeFromDate(daysAgo(5)) },
          { text: "QA is ready.", at: DateTime.unsafeFromDate(daysAgo(5)) },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    STEERING_TEST_TIMEOUT,
  );

  it.effect(
    "adds the gate's guidance and edits for a gate pass",
    () =>
      Effect.gen(function* () {
        yield* seedSteering;

        const steering = yield* load([PRIVATE]);
        const texts = Array.map(steering.guidance, ({ text }) => text);

        expect(texts).toContain("Private guidance.");
        expect(texts).not.toContain("Retired line.");
        expect(Array.map(steering.edits, ({ before }) => before)).toContainEqual(
          Option.some("Private before."),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    STEERING_TEST_TIMEOUT,
  );

  it.effect(
    "bounds guidance to 1200 characters per gate and credits person-written lines",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStory(STORY_ID);
        yield* db.storyGuidance.createMany({
          data: [
            ...Array.makeBy(3, (index) =>
              guidanceRow({ text: `${index}${"x".repeat(499)}`, createdAt: minutesAgo(index) }),
            ),
            guidanceRow({
              text: "Mine.",
              authorKind: "person",
              authorMemberId: BRUNO_MEMBER_ID,
              gateKind: "circle",
              gateKey: PRIVATE,
              createdAt: minutesAgo(1),
            }),
          ],
        });

        const steering = yield* load([PRIVATE]);

        expect(Array.map(steering.guidance, ({ text }) => text.slice(0, 1))).toEqual([
          "0",
          "1",
          "M",
        ]);
        expect(steering.guidance[2]?.origin).toEqual(
          StoryGuidanceOrigin.Person({
            name: "Bruno St John",
            at: DateTime.unsafeFromDate(minutesAgo(1)),
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    STEERING_TEST_TIMEOUT,
  );

  it.effect(
    "counts a person's deletion even when nobody knows exactly who deleted it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStory(STORY_ID);
        yield* db.storySteer.createMany({
          data: [
            steerRow({
              id: "steer-unattributed-deletion",
              memberId: null,
              blockId: "p4",
              beforeText: "Gamma slips a week.",
              afterText: null,
              createdAt: daysAgo(2),
              distilledAt: daysAgo(1),
            }),
          ],
        });

        const steering = yield* load([]);

        expect(steering.deletedSentences).toEqual([
          { text: "Gamma slips a week.", at: DateTime.unsafeFromDate(daysAgo(2)) },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    STEERING_TEST_TIMEOUT,
  );
});
