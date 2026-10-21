import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  Drizzle,
  MeilisearchService,
  makeRedisKeyValueStoreKey,
  RedisClientService,
  S3Service,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { type Context, Duration, Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  UserAlreadyInvitedToThisOrganisationError,
  UserIsAlreadyAMemberOfThisOrganisationError,
} from "#errors/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { inviteLandingPathKey, MemberRPCLive } from "#routes/member";
import { MemberRPC } from "#rpc";
import { BetterAuth } from "#services/index";

vi.mock("#db", () => ({
  createRedis: () => ({}),
  drizzle: {},
  getRedisClient: () => ({}),
  prisma: {},
  redis: {},
}));

vi.mock("#services/index", async () => {
  const effect = await import("effect");

  class BetterAuthTestTag extends effect.Context.Tag("BetterAuthTestTag")<
    BetterAuthTestTag,
    unknown
  >() {}

  return { BetterAuth: BetterAuthTestTag };
});

vi.mock("#marketing/scheduling", async () => {
  const effect = await import("effect");

  return { scheduleActivation: () => effect.Effect.void };
});

interface RedisWrite {
  key: string;
  value: string | object;
  expire: Duration.Duration | undefined;
}

interface InvitationUpdate {
  id: string;
  teamId: string;
}

interface InviteConflicts {
  readonly deactivatedMemberIds?: Readonly<Record<string, string>>;
  readonly pendingEmails?: readonly string[];
}

interface InviteStub {
  readonly cancelledInvitations: string[];
  readonly deactivatedMemberIds: Readonly<Record<string, string>>;
  readonly invitationCreates: string[];
  readonly invitationUpdates: InvitationUpdate[];
  readonly pendingEmails: readonly string[];
  readonly reachableTeamIds: readonly string[];
  readonly redisWrites: RedisWrite[];
}

const createInviteStub = (
  reachableTeamIds: readonly string[] = [],
  { deactivatedMemberIds = {}, pendingEmails = [] }: InviteConflicts = {},
): InviteStub => ({
  cancelledInvitations: [],
  deactivatedMemberIds,
  invitationCreates: [],
  invitationUpdates: [],
  pendingEmails,
  reachableTeamIds,
  redisWrites: [],
});

const pendingInvitationId = (email: string) => `inv_pending_${email}`;

interface BulkInvitePayload {
  emails: readonly string[];
  landingPath?: string;
  teamId?: string;
}

interface BulkInviteResult {
  failures: readonly { email: string; reason: string }[];
  invitations: readonly { email: string; id: string }[];
}

const paidOwner = new Paid({
  paid: true,
  org: { id: "org_1", name: "Reintersect" },
  member: {
    id: "member_owner",
    role: "owner",
    userId: "user_1",
    organizationId: "org_1",
    createdAt: new Date(0),
  },
  session: { userId: "user_1", activeOrganizationId: "org_1" },
  user: { id: "user_1", email: "owner@example.com" },
});

const infraStub = (stub: InviteStub) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    Layer.succeed(BetterAuth, {
      hasPermission: () => Effect.void,
      invitation: {
        cancel: ({ invitationId }: { invitationId: string }) =>
          Effect.sync(() => {
            stub.cancelledInvitations.push(invitationId);
          }),
        create: ({ email }: { email: string }) =>
          Effect.gen(function* () {
            const isPending =
              stub.pendingEmails.includes(email) &&
              !stub.cancelledInvitations.includes(pendingInvitationId(email));

            if (isPending) {
              return yield* new UserAlreadyInvitedToThisOrganisationError({
                message: "Already invited",
              });
            }

            if (stub.deactivatedMemberIds[email]) {
              return yield* new UserIsAlreadyAMemberOfThisOrganisationError({
                message: "Already a member",
              });
            }

            stub.invitationCreates.push(email);

            return { id: `inv_${email}`, role: "member" };
          }),
        list: () =>
          Effect.succeed(
            stub.pendingEmails.map((email) => ({
              email,
              id: pendingInvitationId(email),
              organizationId: "org_1",
            })),
          ),
      },
    } as unknown as Context.Tag.Service<typeof BetterAuth>),
    Layer.succeed(RedisClientService, {
      set: (key: string, value: string | object, options?: { expire?: Duration.Duration }) =>
        Effect.sync(() => {
          stub.redisWrites.push({ key, value, expire: options?.expire });

          return true as const;
        }),
    } as unknown as Context.Tag.Service<typeof RedisClientService>),
    Layer.succeed(
      BackgroundJobs,
      (() => Effect.void) as unknown as Context.Tag.Service<typeof BackgroundJobs>,
    ),
    Layer.succeed(PrismaService, {
      member: {
        findFirst: ({ where }: { where: { user: { email: string } } }) => {
          const memberId = stub.deactivatedMemberIds[where.user.email];

          return Effect.succeed(memberId ? { deactivated: true, id: memberId } : null);
        },
      },
      invitation: {
        update: ({ where, data }: { where: { id: string }; data: { teamId: string } }) =>
          Effect.sync(() => {
            stub.invitationUpdates.push({ id: where.id, teamId: data.teamId });

            return { id: where.id };
          }),
      },
      team: {
        findFirst: ({ where }: { where: { id: string } }) =>
          Effect.succeed(stub.reachableTeamIds.includes(where.id) ? { id: where.id } : null),
      },
    } as unknown as Context.Tag.Service<typeof PrismaService>),
    Layer.succeed(Drizzle, {} as unknown as Context.Tag.Service<typeof Drizzle>),
    Layer.succeed(
      MeilisearchService,
      {} as unknown as Context.Tag.Service<typeof MeilisearchService>,
    ),
    Layer.succeed(S3Service, {} as unknown as Context.Tag.Service<typeof S3Service>),
  );

const runBulkInvite = (payload: BulkInvitePayload, stub: InviteStub) =>
  MemberRPC.accessHandler("BulkInviteMembers").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as (
          payload: BulkInvitePayload,
          options: { headers: Headers.Headers },
        ) => Effect.Effect<BulkInviteResult, unknown>
      )(payload, { headers: Headers.empty }),
    ),
    Effect.provide(MemberRPCLive.pipe(Layer.provide(infraStub(stub)))),
    Effect.provideService(CurrentPaid, paidOwner),
  );

describe("MemberRPC bulk invite landing paths", () => {
  it.effect(
    "stores the landing path for every invitation it creates",
    Effect.fn(function* () {
      const stub = createInviteStub();

      const result = yield* runBulkInvite(
        { emails: ["invitee@example.com"], landingPath: "/posts/post_1" },
        stub,
      );

      expect(result.invitations).toEqual([
        { email: "invitee@example.com", id: "inv_invitee@example.com" },
      ]);
      expect(stub.redisWrites).toHaveLength(1);
      expect(stub.redisWrites[0]?.key).toBe(
        makeRedisKeyValueStoreKey(inviteLandingPathKey("inv_invitee@example.com")),
      );
      expect(stub.redisWrites[0]?.value).toBe("/posts/post_1");
      expect(Duration.toSeconds(stub.redisWrites[0]?.expire ?? Duration.zero)).toBe(604_800);
    }),
  );

  it.effect(
    "ignores a landing path that could send the invited person off site",
    Effect.fn(function* () {
      const stub = createInviteStub();

      const result = yield* runBulkInvite(
        { emails: ["invitee@example.com"], landingPath: "//evil.example.com/posts" },
        stub,
      );

      expect(result.invitations).toHaveLength(1);
      expect(stub.redisWrites).toEqual([]);
    }),
  );
});

describe("MemberRPC bulk invite circles", () => {
  it.effect(
    "attaches the chosen circle to every invitation it creates",
    Effect.fn(function* () {
      const stub = createInviteStub(["team_reachable"]);

      const result = yield* runBulkInvite(
        { emails: ["invitee@example.com"], teamId: "team_reachable" },
        stub,
      );

      expect(result.invitations).toEqual([
        { email: "invitee@example.com", id: "inv_invitee@example.com" },
      ]);
      expect(stub.invitationUpdates).toEqual([
        { id: "inv_invitee@example.com", teamId: "team_reachable" },
      ]);
    }),
  );

  it.effect(
    "leaves the invitation alone when no circle is chosen",
    Effect.fn(function* () {
      const stub = createInviteStub(["team_reachable"]);

      const result = yield* runBulkInvite({ emails: ["invitee@example.com"] }, stub);

      expect(result.invitations).toHaveLength(1);
      expect(stub.invitationUpdates).toEqual([]);
    }),
  );

  it.effect(
    "refuses an invite into a circle the inviter cannot reach",
    Effect.fn(function* () {
      const stub = createInviteStub();

      const result = yield* runBulkInvite(
        { emails: ["invitee@example.com"], teamId: "team_hidden" },
        stub,
      );

      expect(result.failures).toEqual([
        { email: "invitee@example.com", reason: "This circle is not available to you" },
      ]);
      expect(result.invitations).toEqual([]);
      expect(stub.invitationCreates).toEqual([]);
      expect(stub.invitationUpdates).toEqual([]);
    }),
  );
});

describe("invitation creation analytics", () => {
  it.effect("uses the authoritative created invitation ID", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const handler = yield* MemberRPC.accessHandler("BulkInviteMembers");

      const response = yield* handler({ emails: ["invitee@example.com"] }, {
        headers: Headers.empty,
      } as unknown as Headers.Headers);
      const [event] = yield* posthog.getCapturedEvents;
      expect(event).toMatchObject({
        event: "workspace_member_invited",
        properties: {
          invitation_id: response.invitations[0]?.id,
          invite_kind: "new_member",
          invitee_email: "invitee@example.com",
        },
      });
      expect(event?.properties?.invitation_id).toBe("inv_invitee@example.com");
    }).pipe(
      Effect.provide(MemberRPCLive.pipe(Layer.provideMerge(infraStub(createInviteStub())))),
      Effect.provideService(CurrentPaid, paidOwner),
    ),
  );

  it.effect("records who a resent invite went to", () => {
    const stub = createInviteStub([], { pendingEmails: ["invitee@example.com"] });

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const handler = yield* MemberRPC.accessHandler("InviteMember");

      yield* handler({ email: " Invitee@Example.com ", role: "member" }, {
        headers: Headers.empty,
      } as unknown as Headers.Headers);
      const [event] = yield* posthog.getCapturedEvents;

      expect(stub.cancelledInvitations).toEqual([pendingInvitationId("invitee@example.com")]);
      expect(event).toMatchObject({
        event: "workspace_member_invited",
        properties: {
          invitation_id: "inv_invitee@example.com",
          invite_kind: "recreated_invite",
          invitee_email: "invitee@example.com",
        },
      });
    }).pipe(
      Effect.provide(MemberRPCLive.pipe(Layer.provideMerge(infraStub(stub)))),
      Effect.provideService(CurrentPaid, paidOwner),
    );
  });

  it.effect("records who a former member was reinvited as", () => {
    const stub = createInviteStub([], {
      deactivatedMemberIds: { "former@example.com": "member_former" },
    });

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const handler = yield* MemberRPC.accessHandler("InviteMember");

      const response = yield* handler({ email: "former@example.com", role: "admin" }, {
        headers: Headers.empty,
      } as unknown as Headers.Headers);
      const [event] = yield* posthog.getCapturedEvents;

      expect(event).toMatchObject({
        event: "workspace_member_invited",
        properties: {
          invitation_id: response.id,
          invite_kind: "reactivation",
          invitee_email: "former@example.com",
          role: "admin",
          target_member_id: "member_former",
        },
      });
    }).pipe(
      Effect.provide(MemberRPCLive.pipe(Layer.provideMerge(infraStub(stub)))),
      Effect.provideService(CurrentPaid, paidOwner),
    );
  });
});
