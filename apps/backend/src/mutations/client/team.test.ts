import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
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
import { createAllDbsLayer, runMutator } from "@/__test__";
import { teamClientMutators } from "@/mutations/client/team";
import { AlreadyExistsException } from "@/zero/effect/errors";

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
            id: teamId,
            teamMemberId,
            name: "New Team",
            slug: "new-team",
            emoji: "🚀",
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
        expect(createdTeam.teamMembers).toHaveLength(1);
        expect(createdTeam.teamMembers[0].memberId).toBe(BRUNO_MEMBER_ID);
        expect(createdTeam.teamMembers[0].role).toBe("Owner");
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
            id: teamId,
            teamMemberId,
            name: "  Trimmed Team  ",
            slug: "trimmed-team",
            emoji: "🚀",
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
            id: teamId,
            teamMemberId,
            name: "Bruno Only Duplicate",
            slug: "bruno-only", // This slug already exists in seed data
            emoji: "🔥",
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
