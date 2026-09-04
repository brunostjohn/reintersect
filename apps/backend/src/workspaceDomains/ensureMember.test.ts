import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { BetterAuthError } from "#errors/index";
import { BetterAuth } from "#services/index";
import { ensureOrganizationMember } from "#workspaceDomains/ensureMember";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface AddMemberOptions {
  readonly userId: string;
  readonly organizationId: string;
  readonly role: "member" | "admin" | "owner";
}

type AddMemberStub = (
  options: AddMemberOptions,
) => Effect.Effect<{ readonly id: string }, BetterAuthError, PrismaService>;

const createBetterAuthTestLayer = (addMember: AddMemberStub) =>
  Layer.effect(
    BetterAuth,
    Effect.gen(function* () {
      const prisma = yield* PrismaService;

      return {
        organisation: {
          addMember: (options: AddMemberOptions) =>
            addMember(options).pipe(Effect.provideService(PrismaService, prisma)),
          setActive: () => Effect.void,
        },
      } as unknown as BetterAuth;
    }),
  );

const createEnsureMemberTestLayer = (addMember: AddMemberStub) => {
  const base = createServerTestLayer({ seed: false });

  return Layer.mergeAll(base, createBetterAuthTestLayer(addMember).pipe(Layer.provide(base)));
};

const insertMemberRow = ({ organizationId, role, userId }: AddMemberOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.member
      .create({ data: { id: createId(), organizationId, role, userId } })
      .pipe(Effect.orDie);
  });

const insertMemberRowThenFail = (options: AddMemberOptions) =>
  Effect.gen(function* () {
    yield* insertMemberRow(options);

    return yield* new BetterAuthError({ message: "Failed to add member" });
  });

const failToAddMember = () => Effect.fail(new BetterAuthError({ message: "Failed to add member" }));

const seedWorkspace = Effect.fn("test.seedWorkspace")(function* () {
  const db = yield* PrismaService;

  const organizationId = createId();
  const userId = createId();

  yield* db.organization.create({
    data: { id: organizationId, name: "Acme", slug: `acme-${organizationId}` },
  });

  yield* db.user.create({
    data: { id: userId, name: "New Joiner", email: `${userId}@acme.com`, emailVerified: true },
  });

  return { organizationId, userId };
});

describe("ensureOrganizationMember", () => {
  const rejectAddMember = vi.fn(() => Effect.die(new Error("addMember must not run")));

  it.effect(
    "creates the membership through Better Auth when the workspace has none",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedWorkspace();

        const ensured = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

        const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });

        expect(ensured.created).toBe(true);
        expect(members).toStrictEqual([{ id: ensured.memberId }]);
      },
      Effect.provide(createEnsureMemberTestLayer(insertMemberRow)),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the active membership without adding a member again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedWorkspace();
        const memberId = createId();

        yield* db.member.create({
          data: { id: memberId, organizationId, role: "member", userId },
        });

        const ensured = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

        expect(ensured).toStrictEqual({ memberId, created: false });
        expect(rejectAddMember).not.toHaveBeenCalled();
      },
      Effect.provide(createEnsureMemberTestLayer(rejectAddMember)),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reactivates a deactivated membership instead of inserting a second row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedWorkspace();
        const memberId = createId();

        yield* db.member.create({
          data: { id: memberId, organizationId, role: "member", userId, deactivated: true },
        });

        const ensured = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

        const members = yield* db.member.findMany({
          where: { userId },
          select: { id: true, deactivated: true },
        });

        expect(ensured).toStrictEqual({ memberId, created: true });
        expect(members).toStrictEqual([{ id: memberId, deactivated: false }]);
      },
      Effect.provide(createEnsureMemberTestLayer(insertMemberRow)),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "adopts the membership that appeared while Better Auth reported a failure",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedWorkspace();

        const ensured = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

        const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });

        expect(ensured).toStrictEqual({ memberId: members[0]?.id, created: false });
        expect(members).toHaveLength(1);
      },
      Effect.provide(createEnsureMemberTestLayer(insertMemberRowThenFail)),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with the Better Auth error when no membership appeared",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedWorkspace();

        const ensured = yield* ensureOrganizationMember({
          organizationId,
          role: "member",
          userId,
        }).pipe(Effect.exit);

        const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });

        expect(ensured).toStrictEqual(
          Exit.fail(new BetterAuthError({ message: "Failed to add member" })),
        );
        expect(members).toStrictEqual([]);
      },
      Effect.provide(createEnsureMemberTestLayer(failToAddMember)),
    ),
    { timeout: 30_000 },
  );
});
