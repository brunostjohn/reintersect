import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { TeamHeadBackfill } from "./teamHead";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const QUIET_AT = new Date("2026-02-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const circle = (id: string, orgId: string, createdAt: Date) => ({
  id,
  name: id,
  emoji: "🧭",
  slug: id,
  orgId,
  createdAt,
});

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.team.createMany({
    data: [
      {
        ...circle("launch", "acme", BEFORE),
        legacyLatestActivityId: "activity-3",
        legacyLatestStreamEntryId: "entry-3",
        legacyPostCount: 4,
        legacyEventCount: 5,
      },
      circle("quiet", "acme", QUIET_AT),
      circle("late", "acme", AFTER),
      { ...circle("town", "globex", BEFORE), legacyPostCount: 1, legacyEventCount: 1 },
    ],
  });
  yield* db.team.create({
    data: {
      ...circle("headed", "acme", BEFORE),
      head: { create: { postCount: 7, eventCount: 8, createdAt: BEFORE } },
    },
  });
});

const readHeads = Effect.flatMap(PrismaService, (db) =>
  db.teamHead.findMany({
    select: {
      id: true,
      latestActivityId: true,
      latestStreamEntryId: true,
      postCount: true,
      eventCount: true,
      createdAt: true,
    },
    orderBy: { id: "asc" },
  }),
);

const emptyHead = (id: string, createdAt: Date) => ({
  id,
  latestActivityId: null,
  latestStreamEntryId: null,
  postCount: 0,
  eventCount: 0,
  createdAt,
});

const processRequest = (
  organizationId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "workspace", id: organizationId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  TeamHeadBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("TeamHeadBackfill", () => {
  it.effect(
    "discovers workspaces with circles from before the cutoff that have no head row",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { missing: 2 } },
            {
              kind: "workspace",
              id: "globex",
              workspaceIds: ["globex"],
              attributes: { missing: 1 },
            },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "workspace", id: "globex", workspaceIds: ["globex"], attributes: { missing: 1 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "copies each circle's legacy heads, counters and creation time into a head row, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          TeamHeadBackfill.process(processRequest(organizationId)),
        );
        const heads = yield* readHeads;

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 2 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(heads).toEqual([
          { ...emptyHead("headed", BEFORE), postCount: 7, eventCount: 8 },
          {
            id: "launch",
            latestActivityId: "activity-3",
            latestStreamEntryId: "entry-3",
            postCount: 4,
            eventCount: 5,
            createdAt: BEFORE,
          },
          emptyHead("quiet", QUIET_AT),
          { ...emptyHead("town", BEFORE), postCount: 1, eventCount: 1 },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* TeamHeadBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readHeads).toEqual(heads);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* TeamHeadBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readHeads, ({ id }) => id)).toEqual(["headed"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
