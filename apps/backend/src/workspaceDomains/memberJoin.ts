import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import {
  teamHead,
  teamHeadSelect,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option } from "effect";
import { claimChatImportPerson } from "#chatImport/claim";
import { DbError, InviteError } from "#errors/index";
import { scheduleInviteAcceptedMarketing } from "#marketing/scheduling";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { regateJoinedCircles } from "#workspaceDomains/joinedCircles";

interface AddMemberToTeamsOptions {
  readonly memberId: string;
  readonly orgId: string;
  readonly extraTeamIds?: readonly string[];
}

const generalUntilEveryoneCircle = Effect.fn("invite.generalUntilEveryoneCircle")(function* (
  orgId: string,
) {
  const db = yield* PrismaService;

  const everyoneCircles = yield* db.team.count({ where: { orgId, joinPolicy: "everyone" } });

  if (everyoneCircles > 0) return Option.none<string>();

  const general = yield* db.team.findFirst({
    where: { orgId, slug: "general", visibility: "public" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });

  return Option.map(Option.fromNullable(general), ({ id }) => id);
});

const addMemberToTeams = Effect.fn("invite.addMemberToTeams")(function* ({
  memberId,
  orgId,
  extraTeamIds = [],
}: AddMemberToTeamsOptions) {
  const db = yield* PrismaService;

  const fallbackTeam = yield* generalUntilEveryoneCircle(orgId).pipe(
    Effect.mapError(() => new DbError({ message: "Failed to get the General circle" })),
  );
  const fallbackTeamIds = Option.toArray(fallbackTeam);
  const listed = { id: { in: [...extraTeamIds, ...fallbackTeamIds] } };
  const joinedByPolicy = { joinPolicy: { in: ["everyone" as const, "default" as const] } };
  const teams = yield* db.team
    .findMany({
      where: { orgId, OR: [{ visibility: "public" }, joinedByPolicy, listed] },
      select: { id: true, joinPolicy: true, ...teamHeadSelect },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get public teams" })));

  if (teams.length === 0) return Array.empty<string>();

  const existingTeamMembers = yield* db.teamMember
    .findMany({
      where: { memberId, teamId: { in: teams.map((t) => t.id) } },
      select: { id: true, teamId: true, disabled: true, joinedAt: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get existing team members" })));

  const existingByTeamId = new Map(existingTeamMembers.map((tm) => [tm.teamId, tm]));
  const headsByTeamId = new Map(teams.map((team) => [team.id, teamHead(team)]));
  const joiningTeamIds = new Set([
    ...extraTeamIds,
    ...fallbackTeamIds,
    ...teams.filter(({ joinPolicy }) => joinPolicy !== "open").map(({ id }) => id),
  ]);
  const joinedAtFor = (teamId: string) => (joiningTeamIds.has(teamId) ? new Date() : null);
  const now = yield* Clock.currentTimeMillis;
  const readStateFor = (teamId: string) => {
    const head = headsByTeamId.get(teamId);

    return {
      lastSeenActivityId: head?.latestActivityId ?? null,
      chatReadEntryId: initialChatReadEntryId({
        latestStreamEntryId: head?.latestStreamEntryId ?? null,
        at: now,
      }),
    };
  };

  const toReactivate = existingTeamMembers.filter((tm) => tm.disabled);
  const toJoin = existingTeamMembers.filter(
    (tm) => !tm.disabled && tm.joinedAt === null && joiningTeamIds.has(tm.teamId),
  );
  const toInsert = teams.filter((t) => !existingByTeamId.has(t.id));

  if (toReactivate.length > 0) {
    yield* Effect.forEach(toReactivate, (teamMember) =>
      db.$transaction(
        Effect.zipRight(
          db.teamMember.update({
            where: { id: teamMember.id },
            data: {
              disabled: false,
              joinedAt: joinedAtFor(teamMember.teamId),
              updatedAt: new Date(),
            },
          }),
          updateTeamMemberReadStateMany({
            teamMemberIds: [teamMember.id],
            data: readStateFor(teamMember.teamId),
          }),
        ),
      ),
    ).pipe(Effect.mapError(() => new DbError({ message: "Failed to reactivate team members" })));
  }

  if (toJoin.length > 0) {
    yield* db.teamMember
      .updateMany({
        where: { id: { in: toJoin.map(({ id }) => id) } },
        data: { joinedAt: new Date(), updatedAt: new Date() },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to join team members" })));
  }

  if (toInsert.length > 0) {
    const inserted = toInsert.map((t) => ({ id: createId(), teamId: t.id }));

    yield* db
      .$transaction(
        Effect.zipRight(
          db.teamMember.createMany({
            data: inserted.map(({ id, teamId }) => ({
              id,
              teamId,
              memberId,
              role: "member" as const,
              disabled: false,
              notificationMode: "all" as const,
              joinedAt: joinedAtFor(teamId),
              createdAt: new Date(),
              updatedAt: new Date(),
            })),
          }),
          db.teamMemberReadState.createMany({
            data: inserted.map(({ id, teamId }) => ({ id, ...readStateFor(teamId) })),
          }),
        ),
      )
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to add member to public teams" })),
      );
  }

  return Array.appendAll(
    Array.map(toReactivate, ({ teamId }) => teamId),
    Array.map(toInsert, ({ id }) => id),
  );
});

interface CompleteMemberJoinOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly userEmail: string;
  readonly organizationId: string;
  readonly teamIds?: readonly string[];
}

export const completeMemberJoin = Effect.fn("workspaceDomains.completeMemberJoin")(function* ({
  memberId,
  userId,
  userEmail,
  organizationId,
  teamIds,
}: CompleteMemberJoinOptions) {
  const schedule = yield* BackgroundJobs;

  yield* scheduleInviteAcceptedMarketing(userId, organizationId);

  const joinedTeamIds = yield* addMemberToTeams({
    memberId,
    orgId: organizationId,
    extraTeamIds: teamIds,
  });

  yield* regateJoinedCircles({ organizationId, memberId, teamIds: joinedTeamIds });

  yield* claimChatImportPerson({ memberId, userId, email: userEmail }).pipe(
    logAndIgnoreFailure({ label: "Failed to claim Slack import people", context: { memberId } }),
  );

  yield* invalidateMeilisearchTokens([memberId]);

  yield* schedule("sync-organization-subscription-seats", {
    payload: { orgId: organizationId },
  }).pipe(Effect.mapError(() => new InviteError({ message: "Failed to schedule seat update" })));

  yield* scheduleUserMembersSync(userId);
});
