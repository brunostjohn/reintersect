import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { teamClientMutators } from "#mutations/index";

describe("[zero.client] team.create", () => {
  it.effect(
    "should create a team and add creator as owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();
        const teamMemberId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId,
            name: "New Team",
            slug: "new-team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdTeam = yield* db.team
          .findFirst({
            where: { id: teamId },
            include: { teamMembers: true },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdTeam.name).toBe("New Team");
        expect(createdTeam.slug).toBe("new-team");
        expect(createdTeam.emoji).toBe("🚀");
        expect(createdTeam.external).toBe(false);
        expect(createdTeam.teamMembers).toHaveLength(1);
        expect(createdTeam.teamMembers[0].memberId).toBe(BRUNO_MEMBER_ID);
        expect(createdTeam.teamMembers[0].role).toBe("owner");
        expect(createdTeam.teamMembers[0].notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should create an external circle when asked to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            name: "Partners",
            slug: "partners",
            emoji: "🤝",
            visibility: "private",
            external: true,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdTeam = yield* db.team
          .findFirst({ where: { id: teamId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdTeam).toMatchObject({ visibility: "private", external: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should trim team name on creation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();
        const teamMemberId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId,
            name: "  Trimmed Team  ",
            slug: "trimmed-team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdTeam = yield* db.team
          .findFirst({
            where: { id: teamId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdTeam.name).toBe("Trimmed Team");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create a team with duplicate slug",
    Effect.fn(
      function* () {
        const teamId = createId();
        const teamMemberId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId,
            name: "Bruno Only Duplicate",
            slug: "bruno-only", // This slug already exists in seed data
            emoji: "🔥",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Team with this slug already exists",
              entityName: "team",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.create (public)", () => {
  it.effect(
    "should create a public team and provision all org members",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();
        const teamMemberId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId,
            name: "Public Team",
            slug: "public-team",
            emoji: "🌐",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdTeam = yield* db.team
          .findFirst({
            where: { id: teamId },
            include: { teamMembers: { where: { disabled: false } } },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdTeam.visibility).toBe("public");

        // Should have more than just the creator — all active org members
        const activeMembers = yield* db.member.count({
          where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
        });

        expect(createdTeam.teamMembers.length).toBe(activeMembers);

        // Creator should be Owner
        const ownerMember = createdTeam.teamMembers.find((tm) => tm.memberId === BRUNO_MEMBER_ID);
        expect(ownerMember?.role).toBe("owner");

        // Other members should be Member role
        const otherMembers = createdTeam.teamMembers.filter(
          (tm) => tm.memberId !== BRUNO_MEMBER_ID,
        );
        for (const tm of otherMembers) {
          expect(tm.role).toBe("member");
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.updateDescription", () => {
  it.effect(
    "should trim and update a description when the member is an owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(teamClientMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "  Decisions and weekly planning  " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findUnique({ where: { id: ALL_HANDS_TEAM_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.description).toBe("Decisions and weekly planning");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow an admin to update a description",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(teamClientMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "Admin-maintained description" },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findUnique({ where: { id: ALL_HANDS_TEAM_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.description).toBe("Admin-maintained description");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should clear an empty description to null",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { description: "Existing description" },
        });

        const result = yield* runMutator(teamClientMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "   " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findUnique({ where: { id: ALL_HANDS_TEAM_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.description).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject descriptions longer than 500 characters",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamClientMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "x".repeat(501) },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject updates from a non-admin member",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamClientMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "Not allowed" },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.transitionToPrivate", () => {
  it.effect(
    "should fail with invalid team id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPrivate, {
          args: { id: "not-a-valid-cuid" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with non-existent team id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPrivate, {
          args: { id: createId() },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should disable non-admin/non-owner members when transitioning to private",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: {
            memberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
          },
          data: { notificationMode: "all" },
        });

        // All Hands team: Bruno=Owner, Austin=Admin, Fabia=Member
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPrivate, {
          args: { id: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findFirst({
            where: { id: ALL_HANDS_TEAM_ID },
            include: { teamMembers: true },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.visibility).toBe("private");

        // Owner and Admin should still be active
        const brunoTm = team.teamMembers.find((tm) => tm.memberId === BRUNO_MEMBER_ID);
        expect(brunoTm?.disabled).toBe(false);

        const austinTm = team.teamMembers.find((tm) => tm.memberId === AUSTIN_MEMBER_ID);
        expect(austinTm?.disabled).toBe(false);

        // Fabia (Member) should be disabled
        const fabiaTm = team.teamMembers.find((tm) => tm.memberId === FABIA_MEMBER_ID);
        expect(fabiaTm?.disabled).toBe(true);
        expect(fabiaTm?.notificationMode).toBe("all");

        // Only 2 active members remain
        const activeMembers = team.teamMembers.filter((tm) => !tm.disabled);
        expect(activeMembers).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.transitionToPublic", () => {
  it.effect(
    "should fail with invalid team id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPublic, {
          args: { id: "not-a-valid-cuid", createdAt: Date.now() },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with non-existent team id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPublic, {
          args: { id: createId(), createdAt: Date.now() },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should provision all org members when transitioning to public",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: {
            memberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
          },
          data: {
            disabled: true,
            notificationMode: "relevant",
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: new Date("2030-01-08T00:00:00.000Z"),
          },
        });

        // All Hands team: Bruno=Owner, Austin=Admin, Fabia=Member
        const mutatorResult = yield* runMutator(teamClientMutators.transitionToPublic, {
          args: { id: ALL_HANDS_TEAM_ID, createdAt: Date.now() },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findFirst({
            where: { id: ALL_HANDS_TEAM_ID },
            include: { teamMembers: { where: { disabled: false } } },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.visibility).toBe("public");

        const activeMembers = yield* db.member.count({
          where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
        });

        expect(team.teamMembers.length).toBe(activeMembers);

        const fabiaTm = team.teamMembers.find((tm) => tm.memberId === FABIA_MEMBER_ID);
        expect(fabiaTm?.notificationMode).toBe("relevant");
        expect(fabiaTm?.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(fabiaTm?.notificationsMutedUntil).toEqual(new Date("2030-01-08T00:00:00.000Z"));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.delete", () => {
  it.effect(
    "should delete team when user is owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner of bruno-only team
        const mutatorResult = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "bruno-only" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedTeam = yield* db.team
          .findFirst({
            where: { id: BRUNO_TEAM_ID },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedTeam.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete team when user is not owner or admin",
    Effect.fn(
      function* () {
        // Fabia is not a member of bruno-only team
        const mutatorResult = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "bruno-only" },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should delete team when user is admin (not owner)",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Austin is Admin in the frens team (Bruno is Owner)
        const mutatorResult = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "frens" },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedTeam = yield* db.team
          .findFirst({
            where: { id: FRENS_TEAM_ID },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedTeam.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
