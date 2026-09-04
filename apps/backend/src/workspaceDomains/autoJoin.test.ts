import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { BetterAuth } from "#services/index";
import { autoJoinByEmail } from "#workspaceDomains/autoJoin";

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

const BetterAuthTestLayer = Layer.effect(
  BetterAuth,
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      organisation: {
        addMember: ({ organizationId, role, userId }: AddMemberOptions) =>
          db.member.create({ data: { id: createId(), organizationId, role, userId } }),
        setActive: () => Effect.void,
      },
    } as unknown as BetterAuth;
  }),
);

const createAutoJoinTestLayer = () => {
  const base = createServerTestLayer({ seed: false });

  return Layer.mergeAll(
    base,
    RedisKeyValueStoreLayer.pipe(Layer.provide(base)),
    BetterAuthTestLayer.pipe(Layer.provide(base)),
  );
};

interface WorkspaceOptions {
  readonly letUsersJoinByDomain: boolean;
  readonly billable: boolean;
}

const seedWorkspace = Effect.fn("test.seedWorkspace")(function* (options: WorkspaceOptions) {
  const db = yield* PrismaService;

  const organizationId = createId();
  const userId = createId();

  yield* db.organization.create({
    data: {
      id: organizationId,
      name: "Acme",
      slug: `acme-${organizationId}`,
      emailDomain: "acme.com",
      letUsersJoinByDomain: options.letUsersJoinByDomain,
    },
  });

  yield* db.user.create({
    data: {
      id: userId,
      name: "New Joiner",
      email: `${userId}@acme.com`,
      emailVerified: true,
    },
  });

  if (options.billable) {
    yield* db.subscription.create({
      data: {
        id: createId(),
        plan: "team",
        referenceId: organizationId,
        status: "trialing",
        trialEnd: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
  }

  return { organizationId, userId, email: `${userId}@acme.com` };
});

describe("autoJoinByEmail", () => {
  it.effect(
    "joins the workspace that claimed the email domain and remembers it as active",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      const { email, organizationId, userId } = yield* seedWorkspace({
        letUsersJoinByDomain: true,
        billable: true,
      });

      const joined = yield* autoJoinByEmail({ email, userId });

      const members = yield* db.member.findMany({
        where: { userId },
        select: { id: true, organizationId: true, role: true },
      });
      const lastOrg = yield* redis.get(`reintersect::{better-auth}::lastOrg::${userId}`);

      expect(members).toEqual([{ id: expect.any(String), organizationId, role: "member" }]);
      expect(joined).toStrictEqual(Option.some({ memberId: members[0]?.id, organizationId }));
      expect(lastOrg).toBe(organizationId);
    }, Effect.provide(createAutoJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a single membership when the same person joins twice",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, userId } = yield* seedWorkspace({
        letUsersJoinByDomain: true,
        billable: true,
      });

      const first = yield* autoJoinByEmail({ email, userId });
      const second = yield* autoJoinByEmail({ email, userId });

      const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });

      expect(members).toHaveLength(1);
      expect(second).toStrictEqual(first);
    }, Effect.provide(createAutoJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves a pending invitation to win over the claimed domain",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, organizationId, userId } = yield* seedWorkspace({
        letUsersJoinByDomain: true,
        billable: true,
      });
      const inviterId = createId();

      yield* db.user.create({
        data: {
          id: inviterId,
          name: "Existing Owner",
          email: `${inviterId}@acme.com`,
          emailVerified: true,
        },
      });
      yield* db.invitation.create({
        data: {
          id: createId(),
          organizationId,
          email,
          status: "pending",
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          inviterId,
        },
      });

      const joined = yield* autoJoinByEmail({ email, userId });

      const members = yield* db.member.findMany({ where: { userId } });

      expect(joined).toStrictEqual(Option.none());
      expect(members).toEqual([]);
    }, Effect.provide(createAutoJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing while joining by domain is switched off",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, userId } = yield* seedWorkspace({
        letUsersJoinByDomain: false,
        billable: true,
      });

      const joined = yield* autoJoinByEmail({ email, userId });

      const members = yield* db.member.findMany({ where: { userId } });

      expect(joined).toStrictEqual(Option.none());
      expect(members).toEqual([]);
    }, Effect.provide(createAutoJoinTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing while the workspace has no billable subscription",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, userId } = yield* seedWorkspace({
        letUsersJoinByDomain: true,
        billable: false,
      });

      const joined = yield* autoJoinByEmail({ email, userId });

      const members = yield* db.member.findMany({ where: { userId } });

      expect(joined).toStrictEqual(Option.none());
      expect(members).toEqual([]);
    }, Effect.provide(createAutoJoinTestLayer())),
    { timeout: 30_000 },
  );
});
