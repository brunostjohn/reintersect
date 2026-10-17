import type { BackfillScope, JsonObject, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { ENSURE_ROWS_PER_STEP } from "./ensureRowsStep";
import { PostCountsBackfill } from "./postCounts";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const ACTIVE = new Date("2026-02-01T00:00:00.000Z");
const APP_ACTIVE = new Date("2026-01-20T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const EMPTY_DOCUMENT = { type: "doc", content: [] };

const seedCircles = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.team.createMany({
    data: [
      { id: "launch", name: "Launch", emoji: "🚀", slug: "launch", orgId: "acme" },
      { id: "ops", name: "Ops", emoji: "🛠", slug: "ops", orgId: "acme" },
      { id: "town", name: "Town", emoji: "🏙", slug: "town", orgId: "globex" },
    ],
  });
  yield* db.teamHead.createMany({
    data: Array.map(["launch", "ops", "town"], (id) => ({ id, createdAt: BEFORE })),
  });
  yield* db.actor.create({ data: { id: "bot", kind: "agent", displayName: "Bot" } });
});

interface SeedPost {
  readonly id: string;
  readonly teamId: string;
  readonly createdAt?: Date;
  readonly updatedAt?: Date;
  readonly legacyCommentCount?: number;
  readonly legacyEventCount?: number;
  readonly legacyAppEventCount?: number;
  readonly lastAppActivityAt?: Date;
}

const POSTS: ReadonlyArray<SeedPost> = [
  {
    id: "launch-old",
    teamId: "launch",
    updatedAt: ACTIVE,
    legacyCommentCount: 4,
    legacyEventCount: 6,
    legacyAppEventCount: 2,
    lastAppActivityAt: APP_ACTIVE,
  },
  { id: "launch-late", teamId: "launch", createdAt: AFTER, updatedAt: AFTER },
  { id: "ops-old", teamId: "ops", legacyCommentCount: 1, legacyEventCount: 1 },
  { id: "town-old", teamId: "town", legacyCommentCount: 2, legacyEventCount: 3 },
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedCircles;
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(POSTS, ({ createdAt = BEFORE, updatedAt = BEFORE, ...post }) => ({
      ...post,
      title: EMPTY_DOCUMENT,
      content: EMPTY_DOCUMENT,
      authorId: "bot",
      createdAt,
      updatedAt,
    })),
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: "launch-counted",
      teamId: "launch",
      title: EMPTY_DOCUMENT,
      content: EMPTY_DOCUMENT,
      authorId: "bot",
      createdAt: BEFORE,
      updatedAt: BEFORE,
      counts: { create: { commentCount: 9, eventCount: 9, appEventCount: 1, updatedAt: ACTIVE } },
    },
  });
});

const readCounts = Effect.flatMap(PrismaService, (db) =>
  db.teamMessageBoardPostCounts.findMany({
    select: {
      id: true,
      commentCount: true,
      eventCount: true,
      appEventCount: true,
      lastAppEventAt: true,
      updatedAt: true,
    },
    orderBy: { id: "asc" },
  }),
);

interface ProcessRequestOptions {
  readonly teamId: string;
  readonly scope?: BackfillScope;
  readonly checkpoint?: JsonObject | null;
}

const processRequest = ({
  teamId,
  scope = EVERYWHERE,
  checkpoint = null,
}: ProcessRequestOptions): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [], attributes: {} },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  PostCountsBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("PostCountsBackfill", () => {
  it.effect(
    "discovers circles with conversations from before the cutoff that have no counts row",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "circle", id: "launch", workspaceIds: ["acme"], attributes: { missing: 1 } },
            { kind: "circle", id: "ops", workspaceIds: ["acme"], attributes: { missing: 1 } },
            { kind: "circle", id: "town", workspaceIds: ["globex"], attributes: { missing: 1 } },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "circle", id: "town", workspaceIds: ["globex"], attributes: { missing: 1 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "copies each conversation's legacy counters into a counts row, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["launch", "ops", "town"], (teamId) =>
          PostCountsBackfill.process(processRequest({ teamId })),
        );
        const counts = yield* readCounts;

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 1 } },
          { status: "succeeded", metrics: { created: 1 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(counts).toEqual([
          {
            id: "launch-counted",
            commentCount: 9,
            eventCount: 9,
            appEventCount: 1,
            lastAppEventAt: null,
            updatedAt: ACTIVE,
          },
          {
            id: "launch-old",
            commentCount: 4,
            eventCount: 6,
            appEventCount: 2,
            lastAppEventAt: APP_ACTIVE,
            updatedAt: ACTIVE,
          },
          {
            id: "ops-old",
            commentCount: 1,
            eventCount: 1,
            appEventCount: 0,
            lastAppEventAt: null,
            updatedAt: BEFORE,
          },
          {
            id: "town-old",
            commentCount: 2,
            eventCount: 3,
            appEventCount: 0,
            lastAppEventAt: null,
            updatedAt: BEFORE,
          },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* PostCountsBackfill.process(processRequest({ teamId: "launch" }));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readCounts).toEqual(counts);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* PostCountsBackfill.process(
          processRequest({
            teamId: "launch",
            scope: { kind: "workspaces", workspaceIds: ["globex"] },
          }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readCounts, ({ id }) => id)).toEqual(["launch-counted"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "ensures a large circle in bounded steps and resumes from the checkpoint",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCircles;
        yield* db.teamMessageBoardPost.createMany({
          data: Array.makeBy(ENSURE_ROWS_PER_STEP + 1, (n) => ({
            id: `bulk-${String(n).padStart(4, "0")}`,
            teamId: "ops",
            title: EMPTY_DOCUMENT,
            content: EMPTY_DOCUMENT,
            authorId: "bot",
            createdAt: BEFORE,
            updatedAt: BEFORE,
          })),
        });

        const first = yield* PostCountsBackfill.process(processRequest({ teamId: "ops" }));
        const halfway = yield* db.teamMessageBoardPostCounts.count({});
        const second = yield* PostCountsBackfill.process(
          processRequest({
            teamId: "ops",
            checkpoint: first.status === "pending" ? first.checkpoint : null,
          }),
        );

        expect(first).toEqual({
          status: "pending",
          checkpoint: {
            after: `bulk-${String(ENSURE_ROWS_PER_STEP - 1).padStart(4, "0")}`,
            created: ENSURE_ROWS_PER_STEP,
          },
        });
        expect(halfway).toBe(ENSURE_ROWS_PER_STEP);
        expect(second).toEqual({
          status: "succeeded",
          metrics: { created: ENSURE_ROWS_PER_STEP + 1 },
        });
        expect(yield* db.teamMessageBoardPostCounts.count({})).toBe(ENSURE_ROWS_PER_STEP + 1);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
