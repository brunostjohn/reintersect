import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  circleAgentReaderCircleWhere,
  type Prisma,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StoryPass } from "#stories/write/types";
import { loadStoryWriterAccess, loadWorkspaceMemoryScopes } from "#stories/write/writerAccess";

const REMEMBERED_AT = new Date("2030-01-01T00:00:00.000Z");

const remember = Effect.fn("test.writerAccess.remember")(function* (teamId: string) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "knowledge",
      text: `Circle ${teamId} remembers something.`,
      contentHash: id,
      createdAt: REMEMBERED_AT,
      updatedAt: REMEMBERED_AT,
    },
  });
});

describe("loadWorkspaceMemoryScopes", () => {
  it.effect(
    "reaches the memories of every circle the whole workspace can read, and no other",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* Effect.forEach(
          [
            PUBLIC_CIRCLE_ID,
            PUBLIC_POSTS_CIRCLE_ID,
            EXTERNAL_CIRCLE_ID,
            CONNECTED_CIRCLE_ID,
            PRIVATE_CIRCLE_ID,
          ],
          remember,
        );

        const scopes = yield* loadWorkspaceMemoryScopes(REINTERSECT_ORG_ID);
        const teamIds = Array.map(scopes, ({ teamId }) => teamId);

        expect(teamIds).toContain(PUBLIC_CIRCLE_ID);
        expect(teamIds).toContain(PUBLIC_POSTS_CIRCLE_ID);
        expect(
          Array.intersection(teamIds, [EXTERNAL_CIRCLE_ID, CONNECTED_CIRCLE_ID, PRIVATE_CIRCLE_ID]),
        ).toEqual([]);
        expect(
          Array.every(
            scopes,
            ({ kind, organizationId }) =>
              kind === "circle" && organizationId === REINTERSECT_ORG_ID,
          ),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

const seedCircleStory = (id: string, teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "circle",
        audienceTeamId: teamId,
        createdByKind: "agent",
        title: id,
      },
    }),
  );

const audiencePassAccess = (storyId: string) =>
  Effect.map(
    loadStoryWriterAccess({
      organizationId: REINTERSECT_ORG_ID,
      storyId,
      pass: StoryPass.Audience(),
    }),
    ({ reader, memoryScopes }) => ({ reader, memoryScopes: Option.isSome(memoryScopes) }),
  );

const NO_READS = { reader: Option.none(), memoryScopes: false };

describe("loadStoryWriterAccess: workspace reads", () => {
  it.effect(
    "lets a workspace pass read public posts circles, and still no private, external or connected one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* db.story.create({
          data: {
            id: "story-workspace",
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            createdByKind: "agent",
            title: "story-workspace",
          },
        });

        const { reader } = yield* loadStoryWriterAccess({
          organizationId: REINTERSECT_ORG_ID,
          storyId: "story-workspace",
          pass: StoryPass.Audience(),
        });
        const readable = (where: Prisma.TeamWhereInput) =>
          Effect.map(db.team.findMany({ where, select: { id: true } }), (teams) =>
            Array.map(teams, ({ id }) => id),
          );
        const storyReach = yield* readable(circleAgentReaderCircleWhere(Option.getOrThrow(reader)));
        const agentReach = yield* readable(
          circleAgentReaderCircleWhere(circleAgentReader({ orgId: REINTERSECT_ORG_ID })),
        );

        expect(storyReach).toEqual(
          expect.arrayContaining([PUBLIC_CIRCLE_ID, PUBLIC_POSTS_CIRCLE_ID]),
        );
        expect(
          Array.intersection(storyReach, [
            EXTERNAL_CIRCLE_ID,
            CONNECTED_CIRCLE_ID,
            PRIVATE_CIRCLE_ID,
          ]),
        ).toEqual([]);
        expect(agentReach).toContain(PUBLIC_CIRCLE_ID);
        expect(agentReach).not.toContain(PUBLIC_POSTS_CIRCLE_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("loadStoryWriterAccess", () => {
  it.effect(
    "keeps read tools and the grant from a circle whose own Connect peer is active or paused",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedCircleStory("story-connected", CONNECTED_CIRCLE_ID);
        yield* seedCircleStory("story-external", EXTERNAL_CIRCLE_ID);
        yield* seedCircleStory("story-private", PRIVATE_CIRCLE_ID);

        expect(yield* audiencePassAccess("story-connected")).toStrictEqual(NO_READS);
        expect(yield* audiencePassAccess("story-external")).toStrictEqual(NO_READS);
        expect(yield* audiencePassAccess("story-private")).toStrictEqual({
          reader: Option.some(
            circleAgentReader({ orgId: REINTERSECT_ORG_ID, grantCircleId: PRIVATE_CIRCLE_ID }),
          ),
          memoryScopes: true,
        });

        yield* db.teamConnectionPeer.updateMany({
          where: { teamId: CONNECTED_CIRCLE_ID },
          data: { status: "paused" },
        });

        expect(yield* audiencePassAccess("story-connected")).toStrictEqual(NO_READS);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
