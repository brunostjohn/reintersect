import { PrismaService, TeamRole } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { CALL_WITH_PUBLIC_PAGE, invalidatePublicRecaps } from "#calls/publicRecapInvalidation";
import { recordCircleTombstones } from "#circleTimeline/tombstones";
import { ReconcileDeactivatedMemberOwnershipDefinition } from "#jobDefinitions/reconcileDeactivatedMemberOwnership";
import { syncCircleToMeilisearch } from "#jobs/meilisearch/syncCircleToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { CreateTeamDeleteKey } from "#notifications/utils";

interface ReconcileCircleOptions {
  memberId: string;
  orgId: string;
  teamId: string;
}

const reconcileCircle = Effect.fn("ReconcileDeactivatedMemberOwnershipJob.reconcileCircle")(
  function* ({ memberId, orgId, teamId }: ReconcileCircleOptions) {
    const db = yield* PrismaService;

    const publicCallIds = yield* db.call
      .findMany({ where: { teamId, ...CALL_WITH_PUBLIC_PAGE }, select: { id: true } })
      .pipe(Effect.map(Array.map(({ id }) => id)));
    const result = yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.$queryRawUnsafe('SELECT "id" FROM "member" WHERE "id" = $1 FOR UPDATE', memberId);
        yield* db.$queryRawUnsafe('SELECT "id" FROM "Team" WHERE "id" = $1 FOR UPDATE', teamId);

        const team = yield* db.team.findUnique({
          where: { id: teamId, orgId },
          select: { id: true },
        });

        if (!team) return "deleted" as const;

        const departingMembership = yield* db.teamMember.findUnique({
          where: {
            teamId_memberId: { teamId, memberId },
            disabled: false,
            role: TeamRole.owner,
            member: { deactivated: true, organizationId: orgId },
            team: { orgId },
          },
          select: { id: true },
        });

        if (!departingMembership) return "unchanged" as const;

        const candidates = yield* db.teamMember.findMany({
          where: {
            teamId,
            memberId: { not: memberId },
            disabled: false,
            member: { deactivated: false },
          },
          select: { id: true, role: true },
          orderBy: { createdAt: "asc" },
        });
        const successor = pipe(
          candidates,
          Array.findFirst(({ role }) => role === TeamRole.admin),
          Option.orElse(() => Array.head(candidates)),
        );

        if (Option.isNone(successor)) {
          yield* recordCircleTombstones({ organizationId: orgId, teamId });
          yield* db.team.delete({ where: { id: teamId } });
          return "deleted" as const;
        }

        yield* db.teamMember.update({
          where: { id: successor.value.id },
          data: { role: TeamRole.owner },
        });
        yield* db.teamMember.update({
          where: { id: departingMembership.id },
          data: { disabled: true, role: TeamRole.member },
        });

        return "transferred" as const;
      }),
    );

    yield* Effect.all(
      [
        deleteNotificationsByDeleteKeyForAllMembers(CreateTeamDeleteKey(teamId)),
        syncCircleToMeilisearch({ teamId }),
        invalidatePublicRecaps({ callIds: publicCallIds }),
      ],
      { concurrency: 3, discard: true },
    ).pipe(Effect.when(() => result === "deleted"));
  },
);

const findOwnedTeamIds = Effect.fn("ReconcileDeactivatedMemberOwnershipJob.findOwnedTeamIds")(
  function* (memberId: string, orgId: string) {
    const db = yield* PrismaService;

    const memberships = yield* db.teamMember.findMany({
      where: {
        memberId,
        disabled: false,
        role: TeamRole.owner,
        member: { deactivated: true, organizationId: orgId },
        team: { orgId },
      },
      select: { teamId: true },
    });

    return pipe(
      memberships,
      Array.map(({ teamId }) => teamId),
    );
  },
);

export const ReconcileDeactivatedMemberOwnership = implementJob(
  ReconcileDeactivatedMemberOwnershipDefinition,
  {
    run: Effect.fn("ReconcileDeactivatedMemberOwnershipJob.run")(function* ({
      memberId,
      orgId,
      teamIds,
    }) {
      yield* Effect.annotateCurrentSpan({ memberId, orgId, teamIds });

      const discoveredTeamIds = yield* findOwnedTeamIds(memberId, orgId);
      const initialTeamIds = pipe([...teamIds, ...discoveredTeamIds], Array.dedupe);

      yield* Effect.forEach(
        initialTeamIds,
        (teamId) => reconcileCircle({ memberId, orgId, teamId }),
        { discard: true },
      );

      const remainingTeamIds = yield* findOwnedTeamIds(memberId, orgId);

      yield* Effect.forEach(
        remainingTeamIds,
        (teamId) => reconcileCircle({ memberId, orgId, teamId }),
        { discard: true },
      );
    }),
  },
);
