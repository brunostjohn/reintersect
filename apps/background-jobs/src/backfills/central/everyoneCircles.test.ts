import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateTeamHead,
} from "@reintersect/database/turnState";
import { createAllDbsLayer, PgliteTestService } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { EveryoneCirclesBackfill } from "./everyoneCircles";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const FIXTURE_SQL = `
  SET session_replication_role = replica;
  INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId", "visibility", "createdAt",
    "latestActivityId", "latestStreamEntryId") VALUES
    ('general', 'General', 'speech', 'general', 'acme', 'public', '2026-01-01', 'activity-9', 'entry-9'),
    ('general-copy', 'General', 'speech', 'general-copy', 'acme', 'public', '2026-02-01', NULL, NULL),
    ('launch', 'Launch', 'rocket', 'launch', 'acme', 'public', '2026-01-02', NULL, NULL),
    ('hidden', 'General', 'lock', 'general', 'globex', 'private', '2026-01-01', NULL, NULL),
    ('random', 'Random', 'dice', 'random', 'initech', 'public', '2026-01-01', NULL, NULL),
    ('hooli-general', 'General', 'speech', 'general', 'hooli', 'public', '2026-01-01', NULL, NULL),
    ('late-general', 'General', 'speech', 'general', 'umbrella', 'public', '2026-07-01', NULL, NULL),
    ('newco-general', 'General', 'speech', 'general', 'newco', 'public', '2026-07-01', NULL, NULL);
  INSERT INTO "member" ("id", "organizationId", "userId", "role", "deactivated", "createdAt",
    "updatedAt") VALUES
    ('ana', 'acme', 'user-ana', 'owner', false, '2026-01-01', now()),
    ('ben', 'acme', 'user-ben', 'member', false, '2026-01-01', now()),
    ('cy', 'acme', 'user-cy', 'member', false, '2026-01-01', now()),
    ('dee', 'acme', 'user-dee', 'member', true, '2026-01-01', now()),
    ('fay', 'acme', 'user-fay', 'member', false, '2026-07-01', now()),
    ('gus', 'acme', 'user-gus', 'member', false, '2026-01-01', now()),
    ('eve', 'globex', 'user-eve', 'member', false, '2026-01-01', now()),
    ('hal', 'hooli', 'user-hal', 'member', false, '2026-01-01', now());
  INSERT INTO "TeamMember" ("id", "teamId", "memberId", "role", "disabled", "joinedAt",
    "lastSeenActivityId", "createdAt", "updatedAt") VALUES
    ('ana-general', 'general', 'ana', 'owner', false, '2026-01-01', 'activity-9', '2026-01-01', '2026-01-01'),
    ('ben-general', 'general', 'ben', 'member', false, NULL, 'activity-3', '2026-01-03', '2026-01-03'),
    ('cy-general', 'general', 'cy', 'member', true, NULL, 'activity-1', '2026-01-04', '2026-01-04'),
    ('gus-general', 'general', 'gus', 'member', false, NULL, 'activity-2', '2026-01-05', '2026-07-02'),
    ('eve-hidden', 'hidden', 'eve', 'member', false, NULL, NULL, '2026-01-01', '2026-01-01');
  SET session_replication_role = origin;
`;

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;
  const { pglite } = yield* PgliteTestService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
      { id: "hooli", name: "Hooli", createdAt: BEFORE },
      { id: "initech", name: "Initech", createdAt: BEFORE },
      { id: "umbrella", name: "Umbrella", createdAt: BEFORE },
      { id: "newco", name: "Newco", createdAt: AFTER },
    ],
  });
  yield* Effect.promise(() => pglite.exec(FIXTURE_SQL));
});

const processRequest = (
  workspaceId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "workspace", id: workspaceId, workspaceIds: [workspaceId], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readCircles = Effect.gen(function* () {
  const db = yield* PrismaService;

  const policies = yield* db.team.findMany({ select: { id: true, joinPolicy: true } });
  const memberships = yield* db.teamMember.findMany({
    select: {
      id: true,
      teamId: true,
      memberId: true,
      disabled: true,
      joinedAt: true,
      ...teamMemberReadStateSelect,
    },
  });

  return {
    policies: Array.sort(policies, BY_ID),
    memberships: Array.sort(
      Array.map(memberships, (row) => ({
        id: row.id,
        teamId: row.teamId,
        memberId: row.memberId,
        disabled: row.disabled,
        joined: row.joinedAt !== null,
        ...teamMemberReadState(row),
      })),
      BY_ID,
    ),
  };
});

const OPEN_POLICIES = [
  { id: "general-copy", joinPolicy: "open" },
  { id: "hidden", joinPolicy: "open" },
  { id: "hooli-general", joinPolicy: "open" },
  { id: "late-general", joinPolicy: "open" },
  { id: "launch", joinPolicy: "open" },
  { id: "newco-general", joinPolicy: "open" },
  { id: "random", joinPolicy: "open" },
];

interface JoinedMembershipOptions {
  readonly id: string;
  readonly teamId: string;
  readonly memberId: string;
}

const joinedMembership = ({ id, teamId, memberId }: JoinedMembershipOptions) => ({
  id,
  teamId,
  memberId,
  disabled: false,
  joined: true,
  lastSeenActivityId: "activity-9",
  chatReadEntryId: null,
});

const UNTOUCHED_MEMBERSHIPS = [
  {
    ...joinedMembership({ id: "eve-hidden", teamId: "hidden", memberId: "eve" }),
    joined: false,
    lastSeenActivityId: null,
  },
  {
    ...joinedMembership({ id: "gus-general", teamId: "general", memberId: "gus" }),
    joined: false,
    lastSeenActivityId: "activity-2",
  },
];

const testLayer = () => createAllDbsLayer({ seed: false });

describe("EveryoneCirclesBackfill", () => {
  it.effect(
    "makes each workspace's oldest public General everyone's circle and joins everyone",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* EveryoneCirclesBackfill.process(processRequest("acme"));
        const circles = yield* readCircles;

        expect(result).toEqual({
          status: "succeeded",
          metrics: { circles: 1, rejoined: 2, added: 0 },
        });
        expect(circles.policies).toEqual(
          Array.sort([{ id: "general", joinPolicy: "everyone" }, ...OPEN_POLICIES], BY_ID),
        );
        expect(circles.memberships).toEqual(
          Array.sort(
            [
              joinedMembership({ id: "ana-general", teamId: "general", memberId: "ana" }),
              {
                ...joinedMembership({ id: "ben-general", teamId: "general", memberId: "ben" }),
                lastSeenActivityId: "activity-3",
              },
              {
                ...joinedMembership({ id: "cy-general", teamId: "general", memberId: "cy" }),
                chatReadEntryId: "entry-9",
              },
              ...UNTOUCHED_MEMBERSHIPS,
            ],
            BY_ID,
          ),
        );

        const rerun = yield* EveryoneCirclesBackfill.process(processRequest("acme"));

        expect(rerun).toEqual({ status: "skipped", reason: "nothing_to_write" });
        expect(yield* readCircles).toEqual(circles);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "adds a joined membership for an active member who has none",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;
        yield* db.teamMember.delete({ where: { id: "ben-general" } });

        const result = yield* EveryoneCirclesBackfill.process(processRequest("acme"));
        const { memberships } = yield* readCircles;

        expect(result).toEqual({
          status: "succeeded",
          metrics: { circles: 1, rejoined: 1, added: 1 },
        });
        expect(memberships).toContainEqual({
          ...joinedMembership({ id: "general_ben", teamId: "general", memberId: "ben" }),
          chatReadEntryId: "entry-9",
        });
        expect(Array.map(memberships, ({ memberId }) => memberId)).not.toContain("dee");
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "catches a rejoined member up to the circle's head row, not its legacy columns",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;
        yield* updateTeamHead({
          teamId: "general",
          data: { latestActivityId: "activity-12", latestStreamEntryId: "entry-12" },
        });

        yield* EveryoneCirclesBackfill.process(processRequest("acme"));

        const { memberships } = yield* readCircles;

        expect(memberships).toContainEqual({
          ...joinedMembership({ id: "cy-general", teamId: "general", memberId: "cy" }),
          lastSeenActivityId: "activity-12",
          chatReadEntryId: "entry-12",
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "leaves members, memberships and circles that changed after the cutoff alone",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        yield* EveryoneCirclesBackfill.process(processRequest("acme"));
        const umbrella = yield* EveryoneCirclesBackfill.process(processRequest("umbrella"));
        const newco = yield* EveryoneCirclesBackfill.process(processRequest("newco"));

        const { policies, memberships } = yield* readCircles;

        expect(umbrella).toEqual({ status: "skipped", reason: "no_public_general_circle" });
        expect(newco).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(policies).toContainEqual({ id: "late-general", joinPolicy: "open" });
        expect(policies).toContainEqual({ id: "newco-general", joinPolicy: "open" });
        expect(memberships).toContainEqual(UNTOUCHED_MEMBERSHIPS[1]);
        expect(Array.map(memberships, ({ memberId }) => memberId)).not.toContain("fay");
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "discovers the workspaces in scope and says which have no public General",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const discover = (scope: BackfillScope) =>
          EveryoneCirclesBackfill.discover({
            scope,
            cutoff: CUTOFF,
            cursor: null,
            parameters: {},
          });
        const everywhere = yield* discover(EVERYWHERE);
        const chosen = yield* discover({ kind: "workspaces", workspaceIds: ["globex", "hooli"] });
        const outside = yield* EveryoneCirclesBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex", "hooli"] }),
        );
        const globex = yield* EveryoneCirclesBackfill.process(processRequest("globex"));
        const untouched = yield* readCircles;

        expect(everywhere.nextCursor).toBeNull();
        expect(everywhere.items).toEqual([
          { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: {} },
          {
            kind: "workspace",
            id: "globex",
            workspaceIds: ["globex"],
            attributes: { skipReason: "no_public_general_circle" },
          },
          { kind: "workspace", id: "hooli", workspaceIds: ["hooli"], attributes: {} },
          {
            kind: "workspace",
            id: "initech",
            workspaceIds: ["initech"],
            attributes: { skipReason: "no_public_general_circle" },
          },
          {
            kind: "workspace",
            id: "umbrella",
            workspaceIds: ["umbrella"],
            attributes: { skipReason: "no_public_general_circle" },
          },
        ]);
        expect(Array.map(chosen.items, ({ id }) => id)).toEqual(["globex", "hooli"]);
        expect(outside).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(globex).toEqual({ status: "skipped", reason: "no_public_general_circle" });
        expect(untouched.policies).toEqual(
          Array.sort([{ id: "general", joinPolicy: "open" }, ...OPEN_POLICIES], BY_ID),
        );
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "finishes one workspace at a time, so a paused run resumes with the rest",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        yield* EveryoneCirclesBackfill.process(processRequest("acme"));
        const paused = yield* readCircles;
        const resumed = yield* EveryoneCirclesBackfill.process(processRequest("hooli"));
        const finished = yield* readCircles;

        expect(paused.policies).toContainEqual({ id: "hooli-general", joinPolicy: "open" });
        expect(Array.map(paused.memberships, ({ memberId }) => memberId)).not.toContain("hal");
        expect(resumed).toEqual({
          status: "succeeded",
          metrics: { circles: 1, rejoined: 0, added: 1 },
        });
        expect(finished.policies).toContainEqual({ id: "general", joinPolicy: "everyone" });
        expect(finished.policies).toContainEqual({ id: "hooli-general", joinPolicy: "everyone" });
        expect(finished.memberships).toContainEqual({
          ...joinedMembership({
            id: "hooli-general_hal",
            teamId: "hooli-general",
            memberId: "hal",
          }),
          lastSeenActivityId: null,
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
