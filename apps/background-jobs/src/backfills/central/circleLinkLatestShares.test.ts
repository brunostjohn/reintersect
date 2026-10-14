import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { CircleLinkLatestSharesBackfill } from "./circleLinkLatestShares";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const SHARED_AT = Date.parse("2026-01-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

interface SeedShare {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly ref: string;
  readonly minutes: number;
}

const TEAMS = [
  { id: "acme-launch", orgId: "acme" },
  { id: "acme-pricing", orgId: "acme" },
  { id: "globex-ops", orgId: "globex" },
] as const;

const SHARES: ReadonlyArray<SeedShare> = [
  { id: "acme-brief-1", orgId: "acme", teamId: "acme-launch", ref: "web:brief", minutes: 1 },
  { id: "acme-brief-2", orgId: "acme", teamId: "acme-launch", ref: "web:brief", minutes: 2 },
  { id: "acme-deck-1", orgId: "acme", teamId: "acme-launch", ref: "web:deck", minutes: 3 },
  { id: "acme-brief-3", orgId: "acme", teamId: "acme-pricing", ref: "web:brief", minutes: 4 },
  { id: "globex-brief-1", orgId: "globex", teamId: "globex-ops", ref: "web:brief", minutes: 5 },
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme" },
      { id: "globex", name: "Globex" },
    ],
  });
  yield* db.team.createMany({
    data: Array.map(TEAMS, ({ id, orgId }) => ({ id, name: id, emoji: "rocket", slug: id, orgId })),
  });
  yield* db.connectorResource.createMany({
    data: Array.flatMap(["acme", "globex"], (organizationId) =>
      Array.map(["web:brief", "web:deck"], (externalRef) => ({
        organizationId,
        provider: "Web" as const,
        externalRef,
        url: `https://example.com/${externalRef}`,
        title: externalRef,
        description: "",
        details: {},
      })),
    ),
  });
  yield* db.referenceOccurrence.createMany({
    data: Array.map(SHARES, ({ id, orgId, teamId, ref, minutes }) => ({
      id,
      organizationId: orgId,
      provider: "Web" as const,
      externalRef: ref,
      sourceKind: "reply" as const,
      sourceId: id,
      teamId,
      form: "link" as const,
      position: 0,
      createdAt: new Date(SHARED_AT + minutes * 60_000),
    })),
  });
  yield* db.$executeRaw(Prisma.sql`UPDATE "ReferenceOccurrence" SET "latestInCircle" = false`);
});

const readLatest = Effect.flatMap(PrismaService, (db) =>
  db.referenceOccurrence.findMany({
    where: { latestInCircle: true },
    select: { id: true },
    orderBy: { id: "asc" },
  }),
).pipe(Effect.map(Array.map(({ id }) => id)));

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
  CircleLinkLatestSharesBackfill.discover({
    scope,
    cutoff: CUTOFF,
    cursor: null,
    parameters: {},
  });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("CircleLinkLatestSharesBackfill", () => {
  it.effect(
    "discovers workspaces with a circle whose newest share of a link isn't marked",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { stale: 3 } },
            { kind: "workspace", id: "globex", workspaceIds: ["globex"], attributes: { stale: 1 } },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "workspace", id: "globex", workspaceIds: ["globex"], attributes: { stale: 1 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "marks the newest share of each link in each circle, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          CircleLinkLatestSharesBackfill.process(processRequest(organizationId)),
        );
        const marked = yield* readLatest;

        expect(results).toEqual([
          { status: "succeeded", metrics: { rowsUpdated: 3 } },
          { status: "succeeded", metrics: { rowsUpdated: 1 } },
        ]);
        expect(marked).toEqual(["acme-brief-2", "acme-brief-3", "acme-deck-1", "globex-brief-1"]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* CircleLinkLatestSharesBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readLatest).toEqual(marked);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* CircleLinkLatestSharesBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readLatest).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
