import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { AppStreamActivityBackfill } from "./appStreamActivity";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const ACTIVE = new Date("2026-02-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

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
      { id: "launch", name: "Launch", emoji: "🚀", slug: "launch", orgId: "acme" },
      { id: "town", name: "Town", emoji: "🏙", slug: "town", orgId: "globex" },
    ],
  });
  yield* db.appStream.createMany({
    data: [
      {
        id: "acme-github",
        teamId: "launch",
        name: "GitHub",
        createdAt: BEFORE,
        legacyLastEventAt: ACTIVE,
        legacyEventCount: 4,
      },
      { id: "acme-late", teamId: "launch", name: "Linear", createdAt: AFTER },
      {
        id: "globex-sentry",
        teamId: "town",
        name: "Sentry",
        createdAt: BEFORE,
        legacyEventCount: 2,
      },
    ],
  });
  yield* db.appStream.create({
    data: {
      id: "acme-tracked",
      teamId: "launch",
      name: "Vercel",
      createdAt: BEFORE,
      activity: { create: { lastEventAt: BEFORE, eventCount: 9 } },
    },
  });
});

const readActivity = Effect.flatMap(PrismaService, (db) =>
  db.appStreamActivity.findMany({
    select: { id: true, lastEventAt: true, eventCount: true },
    orderBy: { id: "asc" },
  }),
);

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
  AppStreamActivityBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("AppStreamActivityBackfill", () => {
  it.effect(
    "discovers workspaces with app streams from before the cutoff that have no activity row",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { missing: 1 } },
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
    "copies each stream's legacy activity into an activity row, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          AppStreamActivityBackfill.process(processRequest(organizationId)),
        );
        const activity = yield* readActivity;

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 1 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(activity).toEqual([
          { id: "acme-github", lastEventAt: ACTIVE, eventCount: 4 },
          { id: "acme-tracked", lastEventAt: BEFORE, eventCount: 9 },
          { id: "globex-sentry", lastEventAt: null, eventCount: 2 },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* AppStreamActivityBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readActivity).toEqual(activity);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* AppStreamActivityBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readActivity, ({ id }) => id)).toEqual(["acme-tracked"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
