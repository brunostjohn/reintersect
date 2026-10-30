import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import { teamMemberReadState, teamMemberReadStateSelect } from "@reintersect/database/turnState";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Array, Clock, Effect, Exit, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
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

const seedPolicyCircles = Effect.fn("test.seedPolicyCircles")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const everyoneTeamId = createId();
  const defaultTeamId = createId();

  yield* db.team.createMany({
    data: [
      {
        id: everyoneTeamId,
        name: "General",
        slug: "general-everyone",
        emoji: "💬",
        visibility: "public",
        joinPolicy: "everyone",
        orgId: organizationId,
      },
      {
        id: defaultTeamId,
        name: "Onboarding",
        slug: "onboarding",
        emoji: "👋",
        visibility: "public",
        joinPolicy: "default",
        orgId: organizationId,
      },
    ],
  });

  return { everyoneTeamId, defaultTeamId };
});

const seedOpenGenerals = Effect.fn("test.seedOpenGenerals")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const oldest = createId();
  const newer = createId();
  const general = {
    name: "General",
    slug: "general",
    emoji: "💬",
    visibility: "public" as const,
    orgId: organizationId,
  };

  yield* db.team.createMany({
    data: [
      { ...general, id: oldest, createdAt: new Date("2026-01-01T00:00:00.000Z") },
      {
        ...general,
        id: newer,
        slug: "general-newer",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      },
    ],
  });

  return { oldest, newer };
});

const joinedAtByTeam = Effect.fn("test.joinedAtByTeam")(function* (memberId: string) {
  const db = yield* PrismaService;

  const teamMembers = yield* db.teamMember.findMany({
    where: { memberId },
    select: { teamId: true, joinedAt: true },
  });

  return new Map(teamMembers.map(({ teamId, joinedAt }) => [teamId, joinedAt !== null]));
});

const regatePayloads = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === "regate-story-sources"),
      ({ payload }) => payload,
    ),
  ),
);

interface RegateOfOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

const regateOf = ({ organizationId, teamId }: RegateOfOptions) =>
  expect.objectContaining({ organizationId, scope: { _tag: "circle", teamId } });

const storyAccessChanges = (publications: ReadonlyArray<{ channel: string; message: string }>) =>
  Array.map(
    Array.filter(publications, ({ channel }) => channel === STORY_ACCESS_CHANNEL),
    ({ message }) => JSON.parse(message),
  );

describe("completeMemberJoin", () => {
  it.effect(
    "adds the member to public circles only and leaves their waitlist row waiting",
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
        expect(waitlist).toStrictEqual({ accepted: false, acceptedAt: null });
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
          select: { teamId: true, notificationMode: true, joinedAt: true },
        });

        expect(teamMembers.map((teamMember) => teamMember.teamId).sort()).toEqual(
          [privateTeamId, publicTeamId].sort(),
        );
        expect(teamMembers.every((teamMember) => teamMember.notificationMode === "all")).toBe(true);
        expect(teamMembers.find(({ teamId }) => teamId === privateTeamId)?.joinedAt).not.toBeNull();
        expect(teamMembers.find(({ teamId }) => teamId === publicTeamId)?.joinedAt).toBeNull();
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
    "keeps a membership disabled when its read markers fail to reset",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const existing = yield* db.teamMember.create({
          data: { id: createId(), teamId: publicTeamId, memberId, role: "member", disabled: true },
        });
        const updateMany = vi
          .spyOn(db.teamMemberReadState, "updateMany")
          .mockReturnValue(Effect.fail(new Error("read markers unavailable")) as never);

        const result = yield* completeMemberJoin({
          memberId,
          userId,
          userEmail,
          organizationId,
        }).pipe(Effect.exit);

        updateMany.mockRestore();

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          yield* db.teamMember.findUniqueOrThrow({
            where: { id: existing.id },
            include: { readState: true },
          }),
        ).toMatchObject({ disabled: true, readState: null });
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
          include: { readState: true },
        });

        expect(reactivated.disabled).toBe(false);
        expect(reactivated.readState?.chatReadEntryId).toEqual(expect.any(String));
        expect(reactivated.notificationMode).toBe("relevant");
        expect(reactivated.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(reactivated.notificationsMutedUntil).toEqual(new Date("2030-01-08T00:00:00.000Z"));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "joins the everyone and default circles and peeks the other public ones",
    Effect.fn(
      function* () {
        const { memberId, organizationId, privateTeamId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const { everyoneTeamId, defaultTeamId } = yield* seedPolicyCircles(organizationId);

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const joined = yield* joinedAtByTeam(memberId);

        expect(joined.get(everyoneTeamId)).toBe(true);
        expect(joined.get(defaultTeamId)).toBe(true);
        expect(joined.get(publicTeamId)).toBe(false);
        expect(joined.has(privateTeamId)).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "joins the oldest public General while no circle is everyone's yet",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, privateTeamId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const invited = yield* seedJoiningWorkspace();
        const generals = yield* seedOpenGenerals(organizationId);
        const invitedGenerals = yield* seedOpenGenerals(invited.organizationId);

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });
        yield* completeMemberJoin({
          memberId: invited.memberId,
          userId: invited.userId,
          userEmail: invited.userEmail,
          organizationId: invited.organizationId,
          teamIds: [invited.privateTeamId],
        });

        const joined = yield* joinedAtByTeam(memberId);
        const invitedJoins = yield* joinedAtByTeam(invited.memberId);
        const policies = yield* db.team.findMany({
          where: { name: "General", orgId: { in: [organizationId, invited.organizationId] } },
          select: { joinPolicy: true },
        });

        expect(joined.get(generals.oldest)).toBe(true);
        expect(joined.get(generals.newer)).toBe(false);
        expect(joined.get(publicTeamId)).toBe(false);
        expect(joined.has(privateTeamId)).toBe(false);
        expect(Object.fromEntries(invitedJoins)).toEqual({
          [invitedGenerals.oldest]: true,
          [invitedGenerals.newer]: false,
          [invited.publicTeamId]: false,
          [invited.privateTeamId]: true,
        });
        expect(policies.map(({ joinPolicy }) => joinPolicy)).toEqual([
          "open",
          "open",
          "open",
          "open",
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves an open General as a peek once a circle is everyone's",
    Effect.fn(
      function* () {
        const { memberId, organizationId, userEmail, userId } = yield* seedJoiningWorkspace();
        const { oldest, newer } = yield* seedOpenGenerals(organizationId);
        const { everyoneTeamId } = yield* seedPolicyCircles(organizationId);

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const joined = yield* joinedAtByTeam(memberId);

        expect(joined.get(everyoneTeamId)).toBe(true);
        expect(joined.get(oldest)).toBe(false);
        expect(joined.get(newer)).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "regates each circle the join adds and publishes one story access change, once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const leadsTeamId = createId();

        yield* db.team.create({
          data: {
            id: leadsTeamId,
            name: "Leads",
            slug: "leads",
            emoji: "🔒",
            visibility: "private",
            joinPolicy: "default",
            orgId: organizationId,
          },
        });

        const join = completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const first = yield* observeRedisPublications({ operation: join });

        expect(yield* regatePayloads).toHaveLength(2);
        expect(yield* regatePayloads).toEqual(
          expect.arrayContaining([
            regateOf({ organizationId, teamId: leadsTeamId }),
            regateOf({ organizationId, teamId: publicTeamId }),
          ]),
        );
        expect(storyAccessChanges(first.publications)).toStrictEqual([
          { _tag: "member", memberId },
        ]);

        const repeated = yield* observeRedisPublications({ operation: join });

        expect(yield* regatePayloads).toHaveLength(2);
        expect(storyAccessChanges(repeated.publications)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "joins a peeking membership when its circle is one new members join",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, userEmail, userId } = yield* seedJoiningWorkspace();
        const { defaultTeamId } = yield* seedPolicyCircles(organizationId);

        yield* db.teamMember.create({
          data: {
            id: createId(),
            teamId: defaultTeamId,
            memberId,
            role: "member",
            disabled: false,
            joinedAt: null,
          },
        });

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const joined = yield* joinedAtByTeam(memberId);

        expect(joined.get(defaultTeamId)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "starts the member's chat read marker at each public circle's newest message, or when they joined",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { memberId, organizationId, publicTeamId, userEmail, userId } =
          yield* seedJoiningWorkspace();
        const busyTeamId = createId();
        const latestStreamEntryId = createUlid(Date.parse("2026-10-01T09:00:00.000Z"));

        const createdAt = new Date();

        yield* db.team.create({
          data: {
            id: busyTeamId,
            name: "Launch",
            slug: "launch",
            emoji: "🚀",
            visibility: "public",
            orgId: organizationId,
            createdAt,
            head: { create: { latestStreamEntryId, createdAt } },
          },
        });

        const before = yield* Clock.currentTimeMillis;

        yield* completeMemberJoin({ memberId, userId, userEmail, organizationId });

        const after = yield* Clock.currentTimeMillis;
        const markers = yield* db.teamMember.findMany({
          where: { memberId },
          select: { teamId: true, ...teamMemberReadStateSelect },
        });
        const markerOf = (teamId: string) =>
          Option.match(Option.fromNullable(markers.find((marker) => marker.teamId === teamId)), {
            onNone: () => null,
            onSome: (marker) => teamMemberReadState(marker).chatReadEntryId,
          });
        const quiet = markerOf(publicTeamId) ?? "";
        const joinedAt = decodeUlidTime(quiet);

        expect(markers).toHaveLength(2);
        expect(markers.every(({ readState }) => readState !== null)).toBe(true);
        expect(markerOf(busyTeamId)).toBe(latestStreamEntryId);
        expect(quiet).toBe(initialChatReadEntryId({ latestStreamEntryId: null, at: joinedAt }));
        expect(joinedAt).toBeGreaterThanOrEqual(before);
        expect(joinedAt).toBeLessThanOrEqual(after);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
