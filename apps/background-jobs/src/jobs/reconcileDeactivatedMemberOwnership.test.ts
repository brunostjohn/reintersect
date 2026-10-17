import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { MeilisearchTest, MeilisearchTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { ReconcileDeactivatedMemberOwnership } from "#jobs/reconcileDeactivatedMemberOwnership";
import { jobs } from "#jobsList";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";

const JobDependencies = Layer.mergeAll(
  MeilisearchTestLayer,
  S3TestLayer,
  CallSchedulingTestLayer,
  Layer.succeed(RedisClientService, {} as never),
);

interface MakePrismaLayerOptions {
  candidates?: ReadonlyArray<{ id: string; role: "admin" | "member" | "owner" }>;
  departingMembership?: { id: string } | null;
  ownedTeamIds?: ReadonlyArray<string>;
  teamExists?: boolean;
}

const makePrismaLayer = ({
  candidates = [],
  departingMembership = { id: "departing-team-member" },
  ownedTeamIds = ["team-id"],
  teamExists = true,
}: MakePrismaLayerOptions = {}) => {
  const deleteTeam = vi.fn(() => Effect.void);
  const createTombstones = vi.fn(() => Effect.void);
  const purgeSnapshots = vi.fn(() => Effect.void);
  const purgeContextRuns = vi.fn(() => Effect.void);
  const lockRow = vi.fn(() => Effect.succeed([]));
  const updateTeamMember = vi.fn(() => Effect.void);
  const ownershipQueries = [...ownedTeamIds, null];
  const findManyTeamMembers = vi.fn((args: { select?: { teamId?: boolean } }) =>
    args.select?.teamId
      ? Effect.succeed(
          ownershipQueries.shift()
            ? [{ teamId: ownedTeamIds[0] }]
            : ([] as ReadonlyArray<{ teamId: string }>),
        )
      : Effect.succeed(candidates),
  );
  const findTeam = vi
    .fn()
    .mockReturnValueOnce(Effect.succeed(teamExists ? { id: "team-id" } : null))
    .mockReturnValue(Effect.succeed(null));
  const layer = Layer.succeed(PrismaService, {
    call: { findMany: vi.fn(() => Effect.succeed([{ id: "ended-call" }])) },
    circleStreamEntry: {
      findMany: vi.fn(() => Effect.succeed([{ messageId: "message-id" }, { messageId: null }])),
    },
    structuringTombstone: { createMany: createTombstones },
    placementInputSnapshot: { deleteMany: purgeSnapshots },
    referenceContextRun: { deleteMany: purgeContextRuns },
    teamMessageBoardPost: { findMany: vi.fn(() => Effect.succeed([{ id: "post-id" }])) },
    $queryRawUnsafe: lockRow,
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    notification: { findMany: vi.fn(() => Effect.succeed([])) },
    team: { delete: deleteTeam, findUnique: findTeam },
    teamMember: {
      findMany: findManyTeamMembers,
      findUnique: vi.fn(() => Effect.succeed(departingMembership)),
      update: updateTeamMember,
    },
  } as never);

  return {
    createTombstones,
    deleteTeam,
    layer,
    lockRow,
    purgeContextRuns,
    purgeSnapshots,
    updateTeamMember,
  };
};

describe("reconcile deactivated member ownership job", () => {
  const payload = { memberId: "member-id", orgId: "org-id", teamIds: ["team-id"] };

  it("is registered with its repair payload", () => {
    expect(jobs).toContain(ReconcileDeactivatedMemberOwnership);
    expect(Schema.decodeUnknownSync(ReconcileDeactivatedMemberOwnership.payload)(payload)).toEqual(
      payload,
    );
  });

  it.effect("transfers ownership to the oldest active admin", () => {
    const { layer, lockRow, updateTeamMember } = makePrismaLayer({
      candidates: [
        { id: "older-member", role: "member" },
        { id: "admin", role: "admin" },
      ],
    });

    return Effect.gen(function* () {
      yield* ReconcileDeactivatedMemberOwnership.run(payload, Option.none());

      expect(lockRow).toHaveBeenNthCalledWith(
        1,
        'SELECT "id" FROM "member" WHERE "id" = $1 FOR UPDATE',
        "member-id",
      );
      expect(lockRow).toHaveBeenNthCalledWith(
        2,
        'SELECT "id" FROM "Team" WHERE "id" = $1 FOR UPDATE',
        "team-id",
      );
      expect(updateTeamMember).toHaveBeenNthCalledWith(1, {
        where: { id: "admin" },
        data: { role: "owner" },
      });
      expect(updateTeamMember).toHaveBeenNthCalledWith(2, {
        where: { id: "departing-team-member" },
        data: { disabled: true, role: "member" },
      });
    }).pipe(Effect.provide(Layer.merge(layer, JobDependencies)));
  });

  it.effect("deletes a circle without a successor and cleans its artifacts", () => {
    const { createTombstones, deleteTeam, layer, purgeContextRuns, purgeSnapshots } =
      makePrismaLayer();

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const scheduling = yield* CallSchedulingTest;

      yield* ReconcileDeactivatedMemberOwnership.run(payload, Option.none());

      const tombstoned = { organizationId: "org-id", teamId: "team-id", deletedAt: new Date(0) };

      expect(createTombstones).toHaveBeenNthCalledWith(1, {
        data: [{ ...tombstoned, entityId: "message-id", kind: "message" }],
        skipDuplicates: true,
      });
      expect(createTombstones).toHaveBeenNthCalledWith(2, {
        data: [{ ...tombstoned, entityId: "post-id", kind: "conversation" }],
        skipDuplicates: true,
      });
      expect(purgeSnapshots).toHaveBeenNthCalledWith(1, {
        where: { messageIds: { hasSome: ["message-id"] } },
      });
      expect(purgeSnapshots).toHaveBeenNthCalledWith(2, {
        where: { postIds: { hasSome: ["post-id"] } },
      });
      expect(purgeContextRuns).toHaveBeenCalledExactlyOnceWith({
        where: { inputMessageIds: { hasSome: ["message-id"] } },
      });
      expect(deleteTeam).toHaveBeenCalledExactlyOnceWith({ where: { id: "team-id" } });
      expect((yield* meilisearch.getCircles).deleted).toEqual(["team-id"]);
      expect(yield* scheduling.getScheduled).toContainEqual({
        kind: "publicRecapRevalidation",
        options: { callIds: ["ended-call"], delayMs: 0 },
      });
    }).pipe(Effect.provide(Layer.merge(layer, JobDependencies)));
  });

  it.effect("does nothing after the workspace member is reactivated", () => {
    const { deleteTeam, layer, updateTeamMember } = makePrismaLayer({
      departingMembership: null,
      ownedTeamIds: [],
    });

    return Effect.gen(function* () {
      yield* ReconcileDeactivatedMemberOwnership.run(payload, Option.none());

      expect(deleteTeam).not.toHaveBeenCalled();
      expect(updateTeamMember).not.toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.merge(layer, JobDependencies)));
  });
});
