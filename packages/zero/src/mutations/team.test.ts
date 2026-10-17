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
import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import { CircleKindLockedByConnectionError } from "@reintersect/effect/errors";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import {
  AlreadyExistsException,
  EveryoneCircleException,
  InvalidArgumentException,
  NotAllowedException,
} from "#effect/errors";
import { freeCircleSlug, teamClientMutators } from "#mutations/index";

describe("[zero.client] team.create", () => {
  it.effect(
    "automatically suffixes private and reserved slugs within the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const otherOrg = yield* db.organization.create({ data: { name: "Other workspace" } });
        yield* db.team.create({
          data: {
            name: "Elsewhere",
            slug: "elsewhere",
            emoji: "🌍",
            orgId: otherOrg.id,
            head: { create: { createdAt: new Date() } },
          },
        });

        yield* Effect.forEach(
          [
            {
              slug: "bruno-only",
              collision: true,
              external: false,
              id: "abcdefghijklmnopqrstuvwx",
            },
            { slug: "bruno-only", collision: true, external: true, id: "abcdefghijklmnopqrstuvyz" },
            { slug: "all", collision: true, external: false, id: "abcdefghijklmnopqrstuvab" },
            {
              slug: "elsewhere",
              collision: false,
              external: false,
              id: "abcdefghijklmnopqrstuvcd",
            },
          ],
          Effect.fn(function* ({ slug, collision, external, id }) {
            yield* runMutator(teamClientMutators.create, {
              args: {
                id,
                teamMemberId: createId(),
                name: "New circle",
                slug,
                slugSuffixes: external ? ["p9"] : ["k7"],
                emoji: "🌍",
                visibility: "private",
                external,
                createdAt: Date.now(),
              },
              ctx: {
                memberId: AUSTIN_MEMBER_ID,
                orgId: REINTERSECT_ORG_ID,
                userId: AUSTIN_USER_ID,
              },
            });

            const circle = yield* db.team.findUniqueOrThrow({ where: { id } });
            expect(circle.slug).toBe(collision ? `${slug}-${external ? "p9" : "k7"}` : slug);
            expect(circle.external).toBe(external);
          }),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "can retry exhausted candidates with a fresh batch and the same circle ID",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const args = {
          id,
          teamMemberId: createId(),
          name: "Another circle",
          slug: "bruno-only",
          emoji: "🌍",
          visibility: "private" as const,
          createdAt: Date.now(),
        };
        const ctx = {
          memberId: AUSTIN_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: AUSTIN_USER_ID,
        };

        yield* db.team.create({
          data: {
            name: "Taken",
            slug: "bruno-only-k7",
            emoji: "🌍",
            orgId: ctx.orgId,
            head: { create: { createdAt: new Date() } },
          },
        });
        const exhausted = yield* runMutator(teamClientMutators.create, {
          args: { ...args, slugSuffixes: ["k7"] },
          ctx,
        }).pipe(Effect.exit);

        expect(exhausted).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Circle URL candidates are taken. Try again.",
              entityName: "team",
            }),
          ),
        );
        yield* runMutator(teamClientMutators.create, {
          args: { ...args, slugSuffixes: ["p9"] },
          ctx,
        });
        expect(yield* db.team.findUniqueOrThrow({ where: { id } })).toMatchObject({
          slug: "bruno-only-p9",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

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
    "should create a chat circle by default and the kind it is asked for",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const defaultId = createId();
        const chatId = createId();
        const postsId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: defaultId,
            teamMemberId: createId(),
            name: "Kind default",
            slug: "kind-default",
            emoji: "💬",
            visibility: "private",
          },
          ctx,
        });
        yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: chatId,
            teamMemberId: createId(),
            name: "Kind chat",
            slug: "kind-chat",
            emoji: "💬",
            visibility: "private",
            kind: "chat",
          },
          ctx,
        });
        yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: postsId,
            teamMemberId: createId(),
            name: "Kind posts",
            slug: "kind-posts",
            emoji: "🗂",
            visibility: "private",
            kind: "posts",
          },
          ctx,
        });

        const circles = yield* db.team.findMany({
          where: { id: { in: [defaultId, chatId, postsId] } },
          select: { slug: true, kind: true },
          orderBy: { slug: "asc" },
        });

        expect(circles).toStrictEqual([
          { slug: "kind-chat", kind: "chat" },
          { slug: "kind-default", kind: "chat" },
          { slug: "kind-posts", kind: "posts" },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a kind outside chat and posts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            name: "Kind unknown",
            slug: "kind-unknown",
            emoji: "💬",
            visibility: "private",
            // @ts-expect-error unknown kind must fail validation
            kind: "board",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
        expect(yield* db.team.count({ where: { id: teamId } })).toBe(0);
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

  it.effect(
    "refuses the reserved all slug in any case",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();

        const mutatorResult = yield* runMutator(teamClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            name: "All",
            slug: "All",
            emoji: "🌍",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "This slug is reserved",
              argumentName: "slug",
            }),
          ),
        );
        expect(yield* db.team.findFirst({ where: { id: teamId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] freeCircleSlug", () => {
  it.effect(
    "tries an independent candidate after an occupied random suffix",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.create({
          data: {
            name: "Existing suffix",
            slug: "bruno-only-wx",
            emoji: "🌍",
            orgId: REINTERSECT_ORG_ID,
            head: { create: { createdAt: new Date() } },
          },
        });
        const slug = yield* runTransaction(
          freeCircleSlug({
            slug: "bruno-only",
            suffixes: ["wx", "k7p9"],
            orgId: REINTERSECT_ORG_ID,
          }),
        );

        expect(slug).toBe("bruno-only-k7p9");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "suffixes past the reserved all slug",
    Effect.fn(
      function* () {
        const slug = yield* runTransaction(
          freeCircleSlug({
            slug: "all",
            suffixes: ["wx", "k7p9"],
            orgId: REINTERSECT_ORG_ID,
          }),
        );

        expect(slug).toBe("all-wx");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a free slug that only starts with all",
    Effect.fn(
      function* () {
        const slug = yield* runTransaction(
          freeCircleSlug({
            slug: "all-hands-offsite",
            suffixes: ["k7"],
            orgId: REINTERSECT_ORG_ID,
          }),
        );

        expect(slug).toBe("all-hands-offsite");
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
          expect(tm.joinedAt).toBeNull();
        }
        expect(ownerMember?.joinedAt).not.toBeNull();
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

describe("[zero.client] team.updateEmoji", () => {
  it.effect(
    "should trim and store the emoji when the member is an owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(teamClientMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "  🚀  " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.void);

        const team = yield* db.team
          .findUnique({ where: { id: ALL_HANDS_TEAM_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.emoji).toBe("🚀");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow an admin to change the emoji",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(teamClientMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "🧭" },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const team = yield* db.team
          .findUnique({ where: { id: ALL_HANDS_TEAM_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(team.emoji).toBe("🧭");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject an empty emoji",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamClientMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "   " },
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
    "should reject changes from a non-admin member",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamClientMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "🧭" },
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

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const joinPolicyOf = Effect.fn("test.joinPolicyOf")(function* (teamId: string) {
  const db = yield* PrismaService;

  return yield* db.team.findUniqueOrThrow({
    where: { id: teamId },
    select: { joinPolicy: true, visibility: true },
  });
});

describe("[zero.client] team.setJoinPolicy", () => {
  it.effect(
    "lets a circle admin make a public circle one new members join, and undo it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { visibility: "public" } });

        yield* runMutator(teamClientMutators.setJoinPolicy, {
          args: { teamId: FRENS_TEAM_ID, joinPolicy: "default" },
          ctx: AUSTIN_CTX,
        });

        expect(yield* joinPolicyOf(FRENS_TEAM_ID)).toMatchObject({ joinPolicy: "default" });

        yield* runMutator(teamClientMutators.setJoinPolicy, {
          args: { teamId: FRENS_TEAM_ID, joinPolicy: "open" },
          ctx: AUSTIN_CTX,
        });

        expect(yield* joinPolicyOf(FRENS_TEAM_ID)).toMatchObject({ joinPolicy: "open" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a private circle",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamClientMutators.setJoinPolicy, {
          args: { teamId: FRENS_TEAM_ID, joinPolicy: "default" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only public circles can be joined by new members",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to change everyone's circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", joinPolicy: "everyone" },
        });

        const result = yield* runMutator(teamClientMutators.setJoinPolicy, {
          args: { teamId: FRENS_TEAM_ID, joinPolicy: "open" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new EveryoneCircleException({
              message: "Everyone in the workspace is already in this circle",
            }),
          ),
        );
        expect(yield* joinPolicyOf(FRENS_TEAM_ID)).toMatchObject({ joinPolicy: "everyone" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who isn't a circle admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });

        const result = yield* runMutator(teamClientMutators.setJoinPolicy, {
          args: { teamId: ALL_HANDS_TEAM_ID, joinPolicy: "default" },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* joinPolicyOf(ALL_HANDS_TEAM_ID)).toMatchObject({ joinPolicy: "open" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.transitionToPrivate and join policies", () => {
  it.effect(
    "clears new-member joining when a circle goes private",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", joinPolicy: "default" },
        });

        yield* runMutator(teamClientMutators.transitionToPrivate, {
          args: { id: FRENS_TEAM_ID },
          ctx: AUSTIN_CTX,
        });

        expect(yield* joinPolicyOf(FRENS_TEAM_ID)).toEqual({
          joinPolicy: "open",
          visibility: "private",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps everyone's circle public",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", joinPolicy: "everyone" },
        });

        const result = yield* runMutator(teamClientMutators.transitionToPrivate, {
          args: { id: FRENS_TEAM_ID },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new EveryoneCircleException({
              message: "Everyone in the workspace is in this circle, so it stays public",
            }),
          ),
        );
        expect(yield* joinPolicyOf(FRENS_TEAM_ID)).toEqual({
          joinPolicy: "everyone",
          visibility: "public",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.delete on everyone's circle", () => {
  it.effect(
    "refuses to delete the circle everyone in the workspace is in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", joinPolicy: "everyone" },
        });

        const result = yield* runMutator(teamClientMutators.delete, {
          args: { slug: "frens" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new EveryoneCircleException({
              message: "Everyone in the workspace is in this circle, so it can't be deleted",
            }),
          ),
        );
        expect(yield* db.team.findUnique({ where: { id: FRENS_TEAM_ID } })).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.setKind on a connected circle", () => {
  const BRUNO_CTX = {
    memberId: BRUNO_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  };

  interface ConnectAllHandsOptions {
    readonly channelKind: "text" | "forum" | "media";
    readonly status: "invited" | "active" | "paused" | "disconnected";
  }

  const connectAllHands = Effect.fn("test.connectAllHands")(function* ({
    channelKind,
    status,
  }: ConnectAllHandsOptions) {
    const db = yield* PrismaService;

    const connection = yield* db.teamConnection.create({
      data: { status: "active", secret: { create: { linkNonce: createId() } } },
    });

    yield* db.teamConnectionPeer.createMany({
      data: [
        {
          connectionId: connection.id,
          kind: "reintersect",
          role: "host",
          status: "active",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Reintersect",
        },
        {
          connectionId: connection.id,
          kind: channelKind === "text" ? "slack" : "discord",
          role: "peer",
          status,
          chatChannelKind: channelKind,
          displayName: "#launch",
        },
      ],
    });
  });

  const setAllHandsKind = (kind: "chat" | "posts") =>
    runMutator(teamClientMutators.setKind, {
      args: { teamId: ALL_HANDS_TEAM_ID, kind },
      ctx: BRUNO_CTX,
    }).pipe(Effect.exit);

  const kindOfAllHands = Effect.flatMap(PrismaService, (db) =>
    db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID }, select: { kind: true } }),
  );

  const makeAllHandsConversationsOnly = Effect.flatMap(PrismaService, (db) =>
    db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } }),
  );

  it.effect.each([
    { channelKind: "forum", status: "invited" },
    { channelKind: "forum", status: "active" },
    { channelKind: "media", status: "paused" },
  ] as const)("refuses chat while a $channelKind channel is $status on the connection", (options) =>
    Effect.gen(function* () {
      yield* makeAllHandsConversationsOnly;
      yield* connectAllHands(options);

      const result = yield* setAllHandsKind("chat");

      expect(result).toStrictEqual(
        Exit.fail(
          new CircleKindLockedByConnectionError({
            teamId: ALL_HANDS_TEAM_ID,
            requiredKind: "posts",
            message: "Forum and media channels need a conversations circle",
          }),
        ),
      );
      expect(yield* kindOfAllHands).toEqual({ kind: "posts" });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "lets a circle go back to chat once its forum channel has left",
    Effect.fn(
      function* () {
        yield* makeAllHandsConversationsOnly;
        yield* connectAllHands({ channelKind: "forum", status: "disconnected" });

        const result = yield* setAllHandsKind("chat");

        expect(Exit.isSuccess(result)).toBe(true);
        expect(yield* kindOfAllHands).toEqual({ kind: "chat" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each([{ status: "invited" }, { status: "active" }, { status: "paused" }] as const)(
    "refuses conversations only while a text channel is $status on the connection",
    ({ status }) =>
      Effect.gen(function* () {
        yield* connectAllHands({ channelKind: "text", status });

        const toPosts = yield* setAllHandsKind("posts");
        const toChat = yield* setAllHandsKind("chat");

        expect(toPosts).toStrictEqual(
          Exit.fail(
            new CircleKindLockedByConnectionError({
              teamId: ALL_HANDS_TEAM_ID,
              requiredKind: "chat",
              message: "Connected circles stay chat while the connection is live",
            }),
          ),
        );
        expect(Exit.isSuccess(toChat)).toBe(true);
        expect(yield* kindOfAllHands).toEqual({ kind: "chat" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "lets a circle switch to conversations only once its text channel has left",
    Effect.fn(
      function* () {
        yield* connectAllHands({ channelKind: "text", status: "disconnected" });

        const result = yield* setAllHandsKind("posts");

        expect(Exit.isSuccess(result)).toBe(true);
        expect(yield* kindOfAllHands).toEqual({ kind: "posts" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] team.create chat read markers", () => {
  const createCircle = Effect.fn("test.createCircle")(function* (visibility: "public" | "private") {
    const db = yield* PrismaService;
    const teamId = createId();
    const createdAt = Date.now();

    yield* runMutator(teamClientMutators.create, {
      args: {
        createdAt,
        id: teamId,
        teamMemberId: createId(),
        name: "Quiet Room",
        slug: `quiet-room-${visibility}`,
        emoji: "🤫",
        visibility,
      },
      ctx: {
        memberId: BRUNO_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
        userId: BRUNO_USER_ID,
      },
    });

    const rows = yield* db.teamMember.findMany({
      where: { teamId },
      select: { memberId: true, readState: { select: { chatReadEntryId: true } } },
    });
    const memberships = rows.map(({ memberId, readState }) => ({
      memberId,
      chatReadEntryId: readState?.chatReadEntryId,
    }));
    const head = yield* db.teamHead.findUnique({ where: { id: teamId } });

    return {
      memberships,
      head,
      createdAt,
      emptyCircleMarker: initialChatReadEntryId({ latestStreamEntryId: null, at: createdAt }),
    };
  });

  it.effect(
    "starts the creator of a private circle at the moment it was created",
    Effect.fn(
      function* () {
        const { memberships, head, createdAt, emptyCircleMarker } = yield* createCircle("private");

        expect(memberships).toStrictEqual([
          { memberId: BRUNO_MEMBER_ID, chatReadEntryId: emptyCircleMarker },
        ]);
        expect(head).toMatchObject({
          postCount: 0,
          eventCount: 0,
          latestStreamEntryId: null,
          latestActivityId: null,
          createdAt: new Date(createdAt),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts everyone provisioned into a public circle at the moment it was created",
    Effect.fn(
      function* () {
        const { memberships, emptyCircleMarker } = yield* createCircle("public");

        expect(memberships.length).toBeGreaterThan(1);
        for (const { chatReadEntryId } of memberships) {
          expect(chatReadEntryId).toBe(emptyCircleMarker);
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
