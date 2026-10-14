import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { MemberSortNameBackfill } from "./memberSortName";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

interface SeedPerson {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly createdAt?: Date;
}

const PEOPLE: ReadonlyArray<SeedPerson> = [
  { id: "ada", orgId: "acme", name: "  Ada   Lovelace " },
  { id: "bob", orgId: "acme", name: "", firstName: "Bob", lastName: "Builder" },
  { id: "dee", orgId: "acme", name: "Dee Late", createdAt: AFTER },
  { id: "gus", orgId: "globex", name: "Gus Grey" },
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.user.createMany({
    data: Array.map(PEOPLE, ({ id, name, firstName, lastName }) => ({
      id: `user-${id}`,
      name,
      firstName: firstName ?? null,
      lastName: lastName ?? null,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: Array.map(PEOPLE, ({ id, orgId, createdAt = BEFORE }) => ({
      id,
      organizationId: orgId,
      userId: `user-${id}`,
      role: "member",
      createdAt,
    })),
  });
  yield* db.$executeRaw(Prisma.sql`UPDATE "member" SET "sortName" = ''`);
});

const readSortNames = Effect.flatMap(PrismaService, (db) =>
  db.member.findMany({ select: { id: true, sortName: true }, orderBy: { id: "asc" } }),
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
  MemberSortNameBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("MemberSortNameBackfill", () => {
  it.effect(
    "discovers workspaces whose members from before the cutoff have a stale sort name",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { stale: 2 } },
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
    "fills each stale sort name from the display name, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          MemberSortNameBackfill.process(processRequest(organizationId)),
        );
        const filled = yield* readSortNames;

        expect(results).toEqual([
          { status: "succeeded", metrics: { rowsUpdated: 2 } },
          { status: "succeeded", metrics: { rowsUpdated: 1 } },
        ]);
        expect(filled).toEqual([
          { id: "ada", sortName: "ada lovelace" },
          { id: "bob", sortName: "bob builder" },
          { id: "dee", sortName: "" },
          { id: "gus", sortName: "gus grey" },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* MemberSortNameBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readSortNames).toEqual(filled);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* MemberSortNameBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );
        const acme = Array.filter(yield* readSortNames, ({ id }) => id !== "gus");

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(acme).toEqual([
          { id: "ada", sortName: "" },
          { id: "bob", sortName: "" },
          { id: "dee", sortName: "" },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
