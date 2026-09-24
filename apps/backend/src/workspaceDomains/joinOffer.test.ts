import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { BetterAuth } from "#services/index";
import { DomainJoinUnavailable } from "#workspaceDomains/errors";
import {
  acceptDomainJoinOffer,
  dismissDomainJoinOffer,
  findDismissedDomainJoinOffer,
  findDomainJoinOffer,
  restoreDomainJoinOffer,
} from "#workspaceDomains/joinOffer";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const TRIAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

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

const createAcceptTestLayer = () => {
  const base = createServerTestLayer({ seed: false });

  return Layer.mergeAll(
    base,
    RedisKeyValueStoreLayer.pipe(Layer.provide(base)),
    BetterAuthTestLayer.pipe(Layer.provide(base)),
  );
};

const seedPublicCircle = Effect.fn("test.seedPublicCircle")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const teamId = createId();

  yield* db.team.create({
    data: {
      id: teamId,
      name: "General",
      emoji: "wave",
      slug: `general-${teamId}`,
      orgId: organizationId,
      visibility: "public",
    },
  });

  return teamId;
});

const seedOpenWorkspace = Effect.fn("test.seedOpenWorkspace")(function* () {
  const db = yield* PrismaService;

  const organizationId = createId();
  const ownerId = createId();
  const userId = createId();
  const email = `${userId}@acme.com`;

  yield* db.organization.create({
    data: {
      id: organizationId,
      name: "Acme",
      slug: `acme-${organizationId}`,
      emailDomain: "acme.com",
      letUsersJoinByDomain: true,
    },
  });

  yield* db.subscription.create({
    data: {
      id: createId(),
      plan: "team",
      referenceId: organizationId,
      status: "trialing",
      trialEnd: new Date(Date.now() + TRIAL_WINDOW_MS),
    },
  });

  yield* db.user.create({
    data: {
      id: ownerId,
      name: "Existing Owner",
      email: `${ownerId}@acme.com`,
      emailVerified: true,
    },
  });

  yield* db.member.create({
    data: { id: createId(), organizationId, role: "owner", userId: ownerId },
  });

  yield* db.user.create({
    data: { id: userId, name: "New Joiner", email, emailVerified: true },
  });

  return { email, organizationId, userId };
});

describe("findDomainJoinOffer", () => {
  it.effect(
    "offers the workspace that claimed the email domain while its trial is running",
    Effect.fn(
      function* () {
        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(offer).toStrictEqual(
          Option.some({
            organizationId,
            name: "Acme",
            logo: null,
            imageTransformedAt: null,
            memberCount: 1,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the transform stamp next to the workspace logo",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { email, organizationId, userId } = yield* seedOpenWorkspace();
        const transformedAt = new Date("2026-09-01T12:00:00.000Z");

        yield* db.organization.update({
          where: { id: organizationId },
          data: { logo: "orgProfiles/acme/logo.png", imageTransformedAt: transformedAt },
        });

        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(offer).toStrictEqual(
          Option.some({
            organizationId,
            name: "Acme",
            logo: "orgProfiles/acme/logo.png",
            imageTransformedAt: transformedAt.getTime(),
            memberCount: 1,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "offers nothing to someone who already belongs to the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        yield* db.member.create({
          data: { id: createId(), organizationId, role: "member", userId },
        });

        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(offer).toStrictEqual(Option.none());
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "offers nothing once the person has dismissed the workspace",
    Effect.fn(
      function* () {
        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        yield* dismissDomainJoinOffer({ organizationId, userId });

        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(offer).toStrictEqual(Option.none());
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );
});

describe("findDismissedDomainJoinOffer", () => {
  it.effect(
    "returns the dismissed workspace while the live offer stays hidden",
    Effect.fn(
      function* () {
        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        yield* dismissDomainJoinOffer({ organizationId, userId });

        const dismissed = yield* findDismissedDomainJoinOffer({ email, userId });
        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(dismissed).toStrictEqual(
          Option.some({
            organizationId,
            name: "Acme",
            logo: null,
            imageTransformedAt: null,
            memberCount: 1,
          }),
        );
        expect(offer).toStrictEqual(Option.none());
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "hands the offer back to the live lookup once the dismissal is cleared",
    Effect.fn(
      function* () {
        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        yield* dismissDomainJoinOffer({ organizationId, userId });
        yield* restoreDomainJoinOffer({ organizationId, userId });

        const dismissed = yield* findDismissedDomainJoinOffer({ email, userId });
        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(dismissed).toStrictEqual(Option.none());
        expect(offer).toStrictEqual(
          Option.some({
            organizationId,
            name: "Acme",
            logo: null,
            imageTransformedAt: null,
            memberCount: 1,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for someone who has dismissed no workspace",
    Effect.fn(
      function* () {
        const { email, userId } = yield* seedOpenWorkspace();

        const dismissed = yield* findDismissedDomainJoinOffer({ email, userId });

        expect(dismissed).toStrictEqual(Option.none());
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );
});

describe("dismissDomainJoinOffer", () => {
  it.effect(
    "keeps a single dismissal when the same workspace is dismissed twice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { organizationId, userId } = yield* seedOpenWorkspace();

        yield* dismissDomainJoinOffer({ organizationId, userId });
        yield* dismissDomainJoinOffer({ organizationId, userId });

        const dismissals = yield* db.workspaceDomainJoinDismissal.findMany({
          where: { userId },
          select: { organizationId: true },
        });

        expect(dismissals).toStrictEqual([{ organizationId }]);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );
});

describe("restoreDomainJoinOffer", () => {
  it.effect(
    "offers the workspace again once the dismissal is cleared",
    Effect.fn(
      function* () {
        const { email, organizationId, userId } = yield* seedOpenWorkspace();

        yield* dismissDomainJoinOffer({ organizationId, userId });
        yield* restoreDomainJoinOffer({ organizationId, userId });

        const offer = yield* findDomainJoinOffer({ email, userId });

        expect(offer).toStrictEqual(
          Option.some({
            organizationId,
            name: "Acme",
            logo: null,
            imageTransformedAt: null,
            memberCount: 1,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: false })),
    ),
    { timeout: 30_000 },
  );
});

describe("acceptDomainJoinOffer", () => {
  it.effect(
    "completes the join for someone who already belongs to the workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, organizationId, userId } = yield* seedOpenWorkspace();
      const teamId = yield* seedPublicCircle(organizationId);
      const memberId = createId();

      yield* db.member.create({
        data: { id: memberId, organizationId, role: "member", userId },
      });

      const accepted = yield* acceptDomainJoinOffer({ email, organizationId, userId });

      const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });
      const teamMembers = yield* db.teamMember.findMany({
        where: { memberId },
        select: { teamId: true },
      });

      expect(accepted).toStrictEqual({ memberId });
      expect(members).toStrictEqual([{ id: memberId }]);
      expect(teamMembers).toStrictEqual([{ teamId }]);
    }, Effect.provide(createAcceptTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses the join while the person has neither a membership nor an offer",
    Effect.fn(function* () {
      const { email, organizationId, userId } = yield* seedOpenWorkspace();

      yield* dismissDomainJoinOffer({ organizationId, userId });

      const accepted = yield* acceptDomainJoinOffer({ email, organizationId, userId }).pipe(
        Effect.exit,
      );

      expect(accepted).toStrictEqual(
        Exit.fail(
          new DomainJoinUnavailable({
            message: "This workspace is no longer open to joining by email domain.",
            organizationId,
          }),
        ),
      );
    }, Effect.provide(createAcceptTestLayer())),
    { timeout: 30_000 },
  );

  it.effect(
    "restores the public circles when the join is retried",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { email, organizationId, userId } = yield* seedOpenWorkspace();
      const teamId = yield* seedPublicCircle(organizationId);

      const first = yield* acceptDomainJoinOffer({ email, organizationId, userId });

      yield* db.teamMember.deleteMany({ where: { memberId: first.memberId } });

      const second = yield* acceptDomainJoinOffer({ email, organizationId, userId });

      const members = yield* db.member.findMany({ where: { userId }, select: { id: true } });
      const teamMembers = yield* db.teamMember.findMany({
        where: { memberId: first.memberId },
        select: { teamId: true },
      });

      expect(second).toStrictEqual(first);
      expect(members).toStrictEqual([{ id: first.memberId }]);
      expect(teamMembers).toStrictEqual([{ teamId }]);
    }, Effect.provide(createAcceptTestLayer())),
    { timeout: 30_000 },
  );
});
