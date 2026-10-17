import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { TeamMemberReadStateBackfill } from "./teamMemberReadState";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const SEEN_AT = new Date("2026-03-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const PEOPLE = [
  { id: "ada", orgId: "acme" },
  { id: "bob", orgId: "acme" },
  { id: "cy", orgId: "acme" },
  { id: "gus", orgId: "globex" },
] as const;

interface MembershipOptions {
  readonly teamId: string;
  readonly memberId: string;
  readonly createdAt?: Date;
}

const membership = ({ teamId, memberId, createdAt = BEFORE }: MembershipOptions) => ({
  id: `${memberId}-${teamId}`,
  teamId,
  memberId,
  role: "member" as const,
  createdAt,
  updatedAt: createdAt,
});

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.user.createMany({
    data: Array.map(PEOPLE, ({ id }) => ({
      id: `user-${id}`,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: Array.map(PEOPLE, ({ id, orgId }) => ({
      id,
      organizationId: orgId,
      userId: `user-${id}`,
      role: "member",
      createdAt: BEFORE,
    })),
  });
  yield* db.team.createMany({
    data: [
      { id: "launch", name: "Launch", emoji: "🚀", slug: "launch", orgId: "acme" },
      { id: "town", name: "Town", emoji: "🏙", slug: "town", orgId: "globex" },
    ],
  });
  yield* db.teamMember.createMany({
    data: [
      {
        ...membership({ teamId: "launch", memberId: "ada" }),
        legacyLastSeenActivityId: "activity-2",
        legacyChatReadEntryId: "entry-2",
        updatedAt: SEEN_AT,
      },
      membership({ teamId: "launch", memberId: "bob", createdAt: AFTER }),
      membership({ teamId: "town", memberId: "gus" }),
    ],
  });
  yield* db.teamMember.create({
    data: {
      ...membership({ teamId: "launch", memberId: "cy" }),
      readState: { create: { chatReadEntryId: "entry-9", lastSeenActivityId: "activity-9" } },
    },
  });
});

const readStates = Effect.flatMap(PrismaService, (db) =>
  db.teamMemberReadState.findMany({
    select: { id: true, chatReadEntryId: true, lastSeenActivityId: true },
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
  TeamMemberReadStateBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("TeamMemberReadStateBackfill", () => {
  it.effect(
    "discovers workspaces with memberships from before the cutoff that have no read state row",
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
    "copies each membership's legacy read marks into a read state row, once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          TeamMemberReadStateBackfill.process(processRequest(organizationId)),
        );
        const states = yield* readStates;
        const copied = yield* db.teamMemberReadState.findUniqueOrThrow({
          where: { id: "ada-launch" },
          select: { updatedAt: true },
        });

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 1 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(states).toEqual([
          { id: "ada-launch", chatReadEntryId: "entry-2", lastSeenActivityId: "activity-2" },
          { id: "cy-launch", chatReadEntryId: "entry-9", lastSeenActivityId: "activity-9" },
          { id: "gus-town", chatReadEntryId: null, lastSeenActivityId: null },
        ]);
        expect(copied.updatedAt).toEqual(SEEN_AT);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* TeamMemberReadStateBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readStates).toEqual(states);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* TeamMemberReadStateBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readStates, ({ id }) => id)).toEqual(["cy-launch"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
