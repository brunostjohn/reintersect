import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { teamMemberReadState, teamMemberReadStateSelect } from "@reintersect/database/turnState";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { PublicCirclePeekRowsBackfill } from "./publicCirclePeekRows";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

interface SeedMember {
  readonly id: string;
  readonly orgId: string;
  readonly deactivated?: boolean;
  readonly createdAt?: Date;
}

const MEMBERS: ReadonlyArray<SeedMember> = [
  { id: "ada", orgId: "acme" },
  { id: "bob", orgId: "acme" },
  { id: "cy", orgId: "acme", deactivated: true },
  { id: "dee", orgId: "acme", createdAt: AFTER },
  { id: "gus", orgId: "globex" },
  { id: "hal", orgId: "globex" },
];

interface SeedCircle {
  readonly id: string;
  readonly orgId: string;
  readonly visibility: "public" | "private";
  readonly createdAt?: Date;
}

const CIRCLES: ReadonlyArray<SeedCircle> = [
  { id: "lobby", orgId: "acme", visibility: "public" },
  { id: "left", orgId: "acme", visibility: "public" },
  { id: "full", orgId: "acme", visibility: "public" },
  { id: "secret", orgId: "acme", visibility: "private" },
  { id: "late", orgId: "acme", visibility: "public", createdAt: AFTER },
  { id: "town", orgId: "globex", visibility: "public" },
];

interface SeedMembership {
  readonly teamId: string;
  readonly memberId: string;
  readonly disabled?: boolean;
}

const MEMBERSHIPS: ReadonlyArray<SeedMembership> = [
  { teamId: "lobby", memberId: "ada" },
  { teamId: "left", memberId: "bob", disabled: true },
  { teamId: "full", memberId: "ada" },
  { teamId: "full", memberId: "bob" },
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
    data: Array.map(MEMBERS, ({ id }) => ({
      id: `user-${id}`,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: Array.map(MEMBERS, ({ id, orgId, deactivated = false, createdAt = BEFORE }) => ({
      id,
      organizationId: orgId,
      userId: `user-${id}`,
      role: "member",
      deactivated,
      createdAt,
    })),
  });
  yield* db.team.createMany({
    data: Array.map(CIRCLES, ({ id, orgId, visibility, createdAt = BEFORE }) => ({
      id,
      orgId,
      visibility,
      name: id,
      slug: id,
      emoji: "🤝",
      createdAt,
    })),
  });
  yield* db.teamHead.createMany({
    data: Array.map(CIRCLES, ({ id, createdAt = BEFORE }) => ({
      id,
      latestActivityId: `${id}-head`,
      latestStreamEntryId: `${id}-entry`,
      createdAt,
    })),
  });
  yield* db.teamMember.createMany({
    data: Array.map(MEMBERSHIPS, ({ teamId, memberId, disabled = false }) => ({
      id: `${teamId}-${memberId}`,
      teamId,
      memberId,
      role: "member" as const,
      disabled,
      joinedAt: BEFORE,
      createdAt: BEFORE,
      updatedAt: BEFORE,
    })),
  });
});

const readMemberships = Effect.flatMap(PrismaService, (db) =>
  db.teamMember.findMany({
    select: {
      teamId: true,
      memberId: true,
      role: true,
      disabled: true,
      notificationMode: true,
      joinedAt: true,
      updatedAt: true,
      ...teamMemberReadStateSelect,
    },
    orderBy: [{ teamId: "asc" }, { memberId: "asc" }],
  }),
).pipe(
  Effect.map(
    Array.map((row) => ({
      teamId: row.teamId,
      memberId: row.memberId,
      role: row.role,
      disabled: row.disabled,
      notificationMode: row.notificationMode,
      joinedAt: row.joinedAt,
      updatedAt: row.updatedAt,
      ...teamMemberReadState(row),
    })),
  ),
);

const SEEDED = {
  role: "member",
  disabled: false,
  notificationMode: "all",
  joinedAt: BEFORE,
  lastSeenActivityId: null,
  chatReadEntryId: null,
  updatedAt: BEFORE,
};

const peek = (teamId: string) => ({
  role: "member",
  disabled: false,
  notificationMode: "all",
  joinedAt: null,
  lastSeenActivityId: `${teamId}-head`,
  chatReadEntryId: `${teamId}-entry`,
  updatedAt: expect.any(Date),
});

const processRequest = (
  teamId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  PublicCirclePeekRowsBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("PublicCirclePeekRowsBackfill", () => {
  it.effect(
    "discovers public circles from before the cutoff that an active member has no membership of",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "circle", id: "left", workspaceIds: ["acme"], attributes: { missing: 1 } },
            { kind: "circle", id: "lobby", workspaceIds: ["acme"], attributes: { missing: 1 } },
            { kind: "circle", id: "town", workspaceIds: ["globex"], attributes: { missing: 2 } },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "circle", id: "town", workspaceIds: ["globex"], attributes: { missing: 2 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "gives each active member without a membership a peek, leaves existing rows alone, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(
          ["lobby", "left", "town", "full", "secret"],
          (teamId) => PublicCirclePeekRowsBackfill.process(processRequest(teamId)),
        );
        const memberships = yield* readMemberships;

        expect(results).toEqual([
          { status: "succeeded", metrics: { rowsCreated: 1 } },
          { status: "succeeded", metrics: { rowsCreated: 1 } },
          { status: "succeeded", metrics: { rowsCreated: 2 } },
          { status: "skipped", reason: "already_complete" },
          { status: "skipped", reason: "not_public" },
        ]);
        expect(memberships).toEqual([
          { teamId: "full", memberId: "ada", ...SEEDED },
          { teamId: "full", memberId: "bob", ...SEEDED },
          { teamId: "left", memberId: "ada", ...peek("left") },
          { teamId: "left", memberId: "bob", ...SEEDED, disabled: true },
          { teamId: "lobby", memberId: "ada", ...SEEDED },
          { teamId: "lobby", memberId: "bob", ...peek("lobby") },
          { teamId: "town", memberId: "gus", ...peek("town") },
          { teamId: "town", memberId: "hal", ...peek("town") },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* PublicCirclePeekRowsBackfill.process(processRequest("lobby"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readMemberships).toEqual(memberships);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* PublicCirclePeekRowsBackfill.process(
          processRequest("lobby", { kind: "workspaces", workspaceIds: ["globex"] }),
        );
        const lobby = Array.filter(yield* readMemberships, ({ teamId }) => teamId === "lobby");

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(lobby).toEqual([{ teamId: "lobby", memberId: "ada", ...SEEDED }]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
