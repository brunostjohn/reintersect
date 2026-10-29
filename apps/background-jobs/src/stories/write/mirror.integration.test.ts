import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, TestClock } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { markStoryWriting, mirrorStoryWrite } from "#stories/write/mirror";

const NOW = new Date("2026-10-24T12:00:00.000Z");

const LONG_AGO = new Date("2026-09-01T09:00:00.000Z");

interface SourceOptions {
  readonly storyId: string;
  readonly key: string;
  readonly lastActivityAt: Date;
  readonly gate: StoryGate | null;
}

const seedSource = ({ storyId, key, lastActivityAt, gate }: SourceOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const sourceKey = `conv:mirror-${key}`;

    yield* db.storyUnit.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey,
        sourceId: key,
        gateKey: gate ?? "story",
        roomKey: gate ?? "workspace",
        eligible: true,
        startedAt: lastActivityAt,
        lastActivityAt,
        participantIds: [FABIA_MEMBER_ID],
      },
    });
    yield* db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey,
        ...gateColumns(gate),
        assignedBy: "machine",
        assignedRule: "cluster",
        state: "active",
        occurredAt: lastActivityAt,
        lastActivityAt,
      },
    });
  });

describe("mirrorStoryWrite", () => {
  it.effect(
    "stamps the write, bumps the row for Zero and takes activity from shared sources only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* TestClock.setTime(NOW.getTime());

        const story = yield* db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            title: "Launch",
            createdByKind: "agent",
            lastActivityAt: LONG_AGO,
            createdAt: LONG_AGO,
            updatedAt: LONG_AGO,
          },
          select: { id: true },
        });

        yield* seedSource({
          storyId: story.id,
          key: "shared",
          lastActivityAt: new Date("2026-10-10T09:00:00.000Z"),
          gate: null,
        });
        yield* seedSource({
          storyId: story.id,
          key: "private",
          lastActivityAt: new Date("2026-10-20T09:00:00.000Z"),
          gate: circleStoryGate(PRIVATE_CIRCLE_ID),
        });
        yield* markStoryWriting(story.id);

        const writing = yield* db.storyState.findUniqueOrThrow({ where: { storyId: story.id } });

        yield* mirrorStoryWrite({
          organizationId: REINTERSECT_ORG_ID,
          storyId: story.id,
          written: true,
        });

        const after = yield* db.story.findUniqueOrThrow({
          where: { id: story.id },
          include: { state: true },
        });

        expect(writing.writingSince).toStrictEqual(NOW);
        expect(after.lastActivityAt).toStrictEqual(new Date("2026-10-10T09:00:00.000Z"));
        expect(after.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
        expect(after.participantMemberIds).toStrictEqual([FABIA_MEMBER_ID]);
        expect(after.state).toMatchObject({ lastWrittenAt: NOW, writingSince: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the write floor alone when a pass will be retried, so the retry isn't deferred",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* TestClock.setTime(NOW.getTime());

        const story = yield* db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            title: "Launch",
            createdByKind: "agent",
            lastActivityAt: LONG_AGO,
            state: { create: { lastWrittenAt: LONG_AGO } },
          },
          select: { id: true },
        });

        yield* markStoryWriting(story.id);
        yield* mirrorStoryWrite({
          organizationId: REINTERSECT_ORG_ID,
          storyId: story.id,
          written: false,
        });

        const state = yield* db.storyState.findUniqueOrThrow({ where: { storyId: story.id } });

        expect(state).toMatchObject({ lastWrittenAt: LONG_AGO, writingSince: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
