import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { claimChatImportPerson } from "#chatImport/claim";
import { DbError, InviteError } from "#errors/index";
import { scheduleInviteAcceptedMarketing } from "#marketing/scheduling";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";

export type MemberJoinPublicCircles = "join" | "skip";

interface AddMemberToTeamsOptions {
  readonly memberId: string;
  readonly orgId: string;
  readonly extraTeamIds?: readonly string[];
  readonly publicCircles: MemberJoinPublicCircles;
}

const addMemberToTeams = Effect.fn("invite.addMemberToTeams")(function* ({
  memberId,
  orgId,
  extraTeamIds = [],
  publicCircles,
}: AddMemberToTeamsOptions) {
  const db = yield* PrismaService;

  const listed = { id: { in: [...extraTeamIds] } };
  const teams = yield* db.team
    .findMany({
      where: {
        orgId,
        OR: publicCircles === "join" ? [{ visibility: "public" }, listed] : [listed],
      },
      select: { id: true, latestActivityId: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get public teams" })));

  if (teams.length === 0) return;

  const existingTeamMembers = yield* db.teamMember
    .findMany({
      where: { memberId, teamId: { in: teams.map((t) => t.id) } },
      select: { id: true, teamId: true, disabled: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get existing team members" })));

  const existingByTeamId = new Map(existingTeamMembers.map((tm) => [tm.teamId, tm]));
  const latestActivityByTeamId = new Map(teams.map((team) => [team.id, team.latestActivityId]));

  const toReactivate = existingTeamMembers.filter((tm) => tm.disabled);
  const toInsert = teams.filter((t) => !existingByTeamId.has(t.id));

  if (toReactivate.length > 0) {
    yield* Effect.forEach(toReactivate, (teamMember) =>
      db.teamMember.update({
        where: { id: teamMember.id },
        data: {
          disabled: false,
          lastSeenActivityId: latestActivityByTeamId.get(teamMember.teamId) ?? null,
          updatedAt: new Date(),
        },
      }),
    ).pipe(Effect.mapError(() => new DbError({ message: "Failed to reactivate team members" })));
  }

  if (toInsert.length > 0) {
    yield* db.teamMember
      .createMany({
        data: toInsert.map((t) => ({
          id: createId(),
          teamId: t.id,
          memberId,
          role: "member" as const,
          disabled: false,
          notificationMode: "all" as const,
          lastSeenActivityId: t.latestActivityId,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to add member to public teams" })),
      );
  }
});

interface CompleteMemberJoinOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly userEmail: string;
  readonly organizationId: string;
  readonly teamIds?: readonly string[];
  readonly publicCircles?: MemberJoinPublicCircles;
}

export const completeMemberJoin = Effect.fn("workspaceDomains.completeMemberJoin")(function* ({
  memberId,
  userId,
  userEmail,
  organizationId,
  teamIds,
  publicCircles = "join",
}: CompleteMemberJoinOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  yield* scheduleInviteAcceptedMarketing(userId, organizationId);

  yield* addMemberToTeams({
    memberId,
    orgId: organizationId,
    extraTeamIds: teamIds,
    publicCircles,
  });

  yield* claimChatImportPerson({ memberId, userId, email: userEmail }).pipe(
    logAndIgnoreFailure({ label: "Failed to claim Slack import people", context: { memberId } }),
  );

  yield* invalidateMeilisearchTokens([memberId]);

  yield* schedule("sync-organization-subscription-seats", {
    payload: { orgId: organizationId },
  }).pipe(Effect.mapError(() => new InviteError({ message: "Failed to schedule seat update" })));

  yield* scheduleUserMembersSync(userId);

  const waitlist = yield* db.waitlist.findFirst({ where: { email: userEmail } }).pipe(
    Effect.map(Option.fromNullable),
    Effect.mapError(() => new DbError({ message: "Failed to get waitlist" })),
  );

  if (Option.isSome(waitlist)) {
    yield* db.waitlist
      .update({
        where: { id: waitlist.value.id },
        data: { accepted: true, acceptedAt: new Date(), updatedAt: new Date() },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to update waitlist" })));
  }
});
