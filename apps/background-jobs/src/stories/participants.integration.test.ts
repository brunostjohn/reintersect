import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { refreshStoryParticipants, STORY_PARTICIPANTS_MAX } from "#stories/participants";

const at = (day: number) => new Date(Date.UTC(2026, 9, day, 9));

const LONG_AGO = new Date("2026-09-01T09:00:00.000Z");

const PEOPLE = Array.makeBy(10, (index) => `participants-m${index}`);

const seedPeople = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.user.createMany({
    data: Array.map(PEOPLE, (id) => ({
      id: `${id}-user`,
      name: id,
      email: `${id}@participants.example`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: Array.map(PEOPLE, (id) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      userId: `${id}-user`,
      role: "member",
    })),
  });
});

interface StoryOptions {
  readonly circleId?: string;
}

const seedStory = ({ circleId }: StoryOptions = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: circleId === undefined ? "workspace" : "circle",
        audienceTeamId: circleId ?? null,
        title: "Digest windows",
        createdByKind: "agent",
        updatedAt: LONG_AGO,
      },
      select: { id: true },
    }),
  );

interface SourceOptions {
  readonly storyId: string;
  readonly key: string;
  readonly people: ReadonlyArray<string>;
  readonly lastActivityAt: Date;
  readonly gate?: StoryGate;
  readonly state?: "active" | "removed" | "gone";
}

const seedSource = ({ storyId, key, people, lastActivityAt, gate, state }: SourceOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const sourceKey = `conv:participants-${key}`;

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
        participantIds: [...people],
      },
    });
    yield* db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey,
        ...gateColumns(gate ?? null),
        assignedBy: "machine",
        assignedRule: "cluster",
        state: state ?? "active",
        occurredAt: lastActivityAt,
        lastActivityAt,
      },
    });
  });

const participantsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUniqueOrThrow({
      where: { id: storyId },
      select: { participantMemberIds: true, updatedAt: true },
    }),
  );

describe("refreshStoryParticipants", () => {
  it.effect(
    "keeps up to eight members, the most recently active first",
    () =>
      Effect.gen(function* () {
        yield* seedPeople;

        const story = yield* seedStory();
        const [m0, m1, m2, m3, m4, m5, m6, m7, m8, m9] = PEOPLE;

        yield* seedSource({
          storyId: story.id,
          key: "early",
          people: [m0, m1, m2],
          lastActivityAt: at(1),
        });
        yield* seedSource({
          storyId: story.id,
          key: "late",
          people: [m7, m6, m5, m4, m3, m0],
          lastActivityAt: at(20),
        });
        yield* seedSource({
          storyId: story.id,
          key: "middle",
          people: [m9, m8],
          lastActivityAt: at(10),
        });

        const refreshed = yield* refreshStoryParticipants({
          organizationId: REINTERSECT_ORG_ID,
          storyIds: [story.id],
          sourceKeys: [],
        });
        const after = yield* participantsOf(story.id);

        expect(refreshed).toBe(1);
        expect(after.participantMemberIds).toHaveLength(STORY_PARTICIPANTS_MAX);
        expect(after.participantMemberIds).toStrictEqual([m0, m3, m4, m5, m6, m7, m8, m9]);
        expect(after.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never shows people from gated, removed or unknown sources on a workspace story",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();

        yield* seedSource({
          storyId: story.id,
          key: "dm",
          people: [BRUNO_MEMBER_ID],
          lastActivityAt: at(20),
          gate: pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
        });
        yield* seedSource({
          storyId: story.id,
          key: "shared",
          people: [FABIA_MEMBER_ID, "participants-not-a-member"],
          lastActivityAt: at(10),
        });
        yield* seedSource({
          storyId: story.id,
          key: "removed",
          people: [AUSTIN_MEMBER_ID],
          lastActivityAt: at(15),
          state: "removed",
        });

        yield* refreshStoryParticipants({
          organizationId: REINTERSECT_ORG_ID,
          storyIds: [story.id],
          sourceKeys: [],
        });

        const after = yield* participantsOf(story.id);

        expect(after.participantMemberIds).toStrictEqual([FABIA_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never shows people from ungated sources on an external or connected circle's story",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const circles = [
          ["external", EXTERNAL_CIRCLE_ID],
          ["connected", CONNECTED_CIRCLE_ID],
          ["private", PRIVATE_CIRCLE_ID],
        ] as const;
        const storyIds = yield* Effect.forEach(circles, ([label, circleId]) =>
          Effect.gen(function* () {
            const story = yield* seedStory({ circleId });

            yield* seedSource({
              storyId: story.id,
              key: `${label}-public`,
              people: [AUSTIN_MEMBER_ID],
              lastActivityAt: at(20),
            });
            yield* seedSource({
              storyId: story.id,
              key: `${label}-own`,
              people: [FABIA_MEMBER_ID],
              lastActivityAt: at(10),
              gate: circleStoryGate(circleId),
            });

            return story.id;
          }),
        );

        yield* refreshStoryParticipants({
          organizationId: REINTERSECT_ORG_ID,
          storyIds,
          sourceKeys: [],
        });

        const after = yield* Effect.forEach(storyIds, (storyId) =>
          Effect.map(participantsOf(storyId), ({ participantMemberIds }) => participantMemberIds),
        );

        expect(after).toStrictEqual([
          [FABIA_MEMBER_ID],
          [FABIA_MEMBER_ID],
          [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID],
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "shows people from a circle story's own circle and finds stories by their source keys",
    () =>
      Effect.gen(function* () {
        const circle = yield* seedStory({ circleId: ALL_HANDS_TEAM_ID });
        const untouched = yield* seedStory();

        yield* seedSource({
          storyId: circle.id,
          key: "circle",
          people: [AUSTIN_MEMBER_ID],
          lastActivityAt: at(12),
          gate: circleStoryGate(ALL_HANDS_TEAM_ID),
        });
        yield* seedSource({
          storyId: untouched.id,
          key: "elsewhere",
          people: [BRUNO_MEMBER_ID],
          lastActivityAt: at(12),
        });

        yield* refreshStoryParticipants({
          organizationId: REINTERSECT_ORG_ID,
          storyIds: [],
          sourceKeys: ["conv:participants-circle"],
        });

        const touched = yield* participantsOf(circle.id);
        const other = yield* participantsOf(untouched.id);

        expect(touched.participantMemberIds).toStrictEqual([AUSTIN_MEMBER_ID]);
        expect(other.participantMemberIds).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "treats a circle holding an imported Slack shared channel like an external circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const chatImport = yield* db.chatImport.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
          select: { id: true },
        });
        const circles = [
          { circleId: PUBLIC_CIRCLE_ID, sharedWithTeamIds: ["T_PARTNER"] },
          { circleId: PUBLIC_POSTS_CIRCLE_ID, sharedWithTeamIds: [] },
        ];

        yield* Effect.forEach(circles, ({ circleId, sharedWithTeamIds }, position) =>
          db.chatImportGroup.create({
            data: {
              importId: chatImport.id,
              name: circleId,
              emoji: "🧪",
              position,
              confirmed: true,
              teamId: circleId,
              channels: {
                create: {
                  importId: chatImport.id,
                  sourceChannelId: `C_${circleId}`,
                  name: circleId,
                  sharedWithTeamIds,
                },
              },
            },
          }),
        );

        const storyIds = yield* Effect.forEach(circles, ({ circleId }) =>
          Effect.gen(function* () {
            const story = yield* seedStory({ circleId });

            yield* seedSource({
              storyId: story.id,
              key: `${circleId}-public`,
              people: [AUSTIN_MEMBER_ID],
              lastActivityAt: at(20),
            });
            yield* seedSource({
              storyId: story.id,
              key: `${circleId}-own`,
              people: [FABIA_MEMBER_ID],
              lastActivityAt: at(10),
              gate: circleStoryGate(circleId),
            });

            return story.id;
          }),
        );

        yield* refreshStoryParticipants({
          organizationId: REINTERSECT_ORG_ID,
          storyIds,
          sourceKeys: [],
        });

        const after = yield* Effect.forEach(storyIds, (storyId) =>
          Effect.map(participantsOf(storyId), ({ participantMemberIds }) => participantMemberIds),
        );

        expect(after).toStrictEqual([[FABIA_MEMBER_ID], [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID]]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
