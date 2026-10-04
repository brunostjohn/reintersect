import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { completeMemberJoin } from "#workspaceDomains/memberJoin";

const seedJoiningWorkspace = Effect.fn("test.seedJoiningWorkspace")(function* () {
  const db = yield* PrismaService;

  const organizationId = createId();
  const userId = createId();
  const memberId = createId();
  const publicTeamId = createId();
  const privateTeamId = createId();
  const userEmail = `${userId}@example.com`;

  yield* db.organization.create({
    data: { id: organizationId, name: "Joining Workspace" },
  });
  yield* db.user.create({
    data: {
      id: userId,
      name: "Joining Member",
      email: userEmail,
      emailVerified: true,
    },
  });
  yield* db.member.create({
    data: { id: memberId, userId, organizationId, role: "member" },
  });
  yield* db.team.createMany({
    data: [
      {
        id: publicTeamId,
        name: "Everyone",
        slug: "everyone",
        emoji: "🌍",
        visibility: "public",
        orgId: organizationId,
      },
      {
        id: privateTeamId,
        name: "Founders",
        slug: "founders",
        emoji: "🔒",
        visibility: "private",
        orgId: organizationId,
      },
    ],
  });

  return { memberId, organizationId, privateTeamId, publicTeamId, userEmail, userId };
});

describe("completeMemberJoin", () => {
  it.effect(
    "adds the member to public circles only and accepts their waitlist row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();

        yield* db.waitlist.create({
          data: { id: createId(), email: userEmail },
        });

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const teamMembers = yield* db.teamMember.findMany({
          where: { memberId },
          select: {
            teamId: true,
            role: true,
            disabled: true,
            notificationMode: true,
          },
        });
        const waitlist = yield* db.waitlist.findUniqueOrThrow({
          where: { email: userEmail },
          select: { accepted: true, acceptedAt: true },
        });

        expect(teamMembers).toEqual([
          {
            teamId: publicTeamId,
            role: "member",
            disabled: false,
            notificationMode: "all",
          },
        ]);
        expect(waitlist.accepted).toBe(true);
        expect(waitlist.acceptedAt).toBeInstanceOf(Date);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "adds the invited private circle alongside the public ones",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, privateTeamId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();

        yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
          teamIds: [privateTeamId],
        });

        const teamMembers = yield* db.teamMember.findMany({
          where: { memberId },
          select: { teamId: true, notificationMode: true },
        });

        expect(teamMembers.map((teamMember) => teamMember.teamId).sort()).toEqual(
          [privateTeamId, publicTeamId].sort(),
        );
        expect(teamMembers.every((teamMember) => teamMember.notificationMode === "all")).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "adds only the listed circles when the join skips the public ones",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, privateTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();

        yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
          teamIds: [privateTeamId],
          publicCircles: "skip",
        });

        const teamMembers = yield* db.teamMember.findMany({
          where: { memberId },
          select: { teamId: true },
        });

        expect(teamMembers).toEqual([{ teamId: privateTeamId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "ignores a circle that belongs to another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const foreign = yield* seedJoiningWorkspace();

        yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
          teamIds: [foreign.privateTeamId],
        });

        const teamMembers = yield* db.teamMember.findMany({
          where: { memberId },
          select: { teamId: true },
        });

        expect(teamMembers).toEqual([{ teamId: publicTeamId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps one membership per circle when the join runs twice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, privateTeamId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();

        yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
          teamIds: [privateTeamId],
        });
        yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
          teamIds: [privateTeamId],
        });

        const teamMembers = yield* db.teamMember.findMany({
          where: { memberId },
          select: { teamId: true },
        });

        expect(teamMembers.map((teamMember) => teamMember.teamId).sort()).toEqual(
          [privateTeamId, publicTeamId].sort(),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "preserves notification preferences when reactivating existing memberships",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();

        const existing = yield* db.teamMember.create({
          data: {
            id: createId(),
            teamId: publicTeamId,
            memberId,
            role: "member",
            disabled: true,
            notificationMode: "relevant",
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: new Date("2030-01-08T00:00:00.000Z"),
          },
        });

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const reactivated = yield* db.teamMember.findUniqueOrThrow({
          where: { id: existing.id },
        });

        expect(reactivated.disabled).toBe(false);
        expect(reactivated.notificationMode).toBe("relevant");
        expect(reactivated.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(reactivated.notificationsMutedUntil).toEqual(new Date("2030-01-08T00:00:00.000Z"));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
