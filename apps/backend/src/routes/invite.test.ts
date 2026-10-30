import { Headers, HttpApi, HttpLayerRouter, HttpServer, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, S3Service } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { type Context, Effect, Layer, Schema, TestClock } from "effect";
import { vi } from "vitest";
import { InviteApi } from "#api";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { InviteApiLive, InviteRPCLive } from "#routes/invite";
import { InviteRPC } from "#rpc";
import { BetterAuth } from "#services/index";

vi.mock("#services/index", async () => {
  const effect = await import("effect");
  return { BetterAuth: effect.Context.GenericTag("InviteAnalyticsAuth") };
});
vi.mock("#billing/currentBillableSubscription", async () => {
  const effect = await import("effect");
  return { assertCurrentBillableSubscriptionRow: () => effect.Effect.void };
});
vi.mock("#marketing/scheduling", async () => {
  const effect = await import("effect");
  return { scheduleActivation: () => effect.Effect.void };
});
vi.mock("#workspaceDomains/memberJoin", async () => {
  const effect = await import("effect");
  return { completeMemberJoin: () => effect.Effect.void };
});
vi.mock("#routes/member", () => ({
  inviteLandingPathKey: (id: string) => id,
  isUsableInviteLandingPath: () => true,
}));

class InvitationRejected extends Schema.TaggedError<InvitationRejected>()(
  "InvitationRejected",
  {},
) {}

const CREATED_AT = new Date("2026-09-01T00:00:00Z");
const member = {
  id: "accepted-member",
  user: { id: "accepted-user", email: "accepted@example.com" },
};

const fixture = (rejectAcceptance = false, failMetadata = false) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    KeyValueStore.layerMemory,
    Layer.succeed(
      BackgroundJobs,
      (() => Effect.void) as unknown as Context.Tag.Service<typeof BackgroundJobs>,
    ),
    Layer.succeed(RedisClientService, {} as Context.Tag.Service<typeof RedisClientService>),
    Layer.succeed(StoryScheduler, {} as Context.Tag.Service<typeof StoryScheduler>),
    Layer.succeed(BetterAuth, {
      session: { get: () => Effect.succeed({ session: {}, user: member.user }) },
      invitation: {
        get: () => Effect.succeed({ organizationId: "org-1" }),
        accept: () =>
          rejectAcceptance ? Effect.fail(new InvitationRejected()) : Effect.succeed({ member }),
      },
    } as unknown as Context.Tag.Service<typeof BetterAuth>),
    Layer.succeed(PrismaService, {
      invitation: {
        findUnique: () => Effect.succeed({ teamId: null, inviterId: "inviter-user" }),
        findUniqueOrThrow: () =>
          failMetadata
            ? Effect.fail(new InvitationRejected())
            : Effect.succeed({ createdAt: CREATED_AT }),
      },
      member: { findUnique: () => Effect.succeed(member) },
    } as unknown as Context.Tag.Service<typeof PrismaService>),
  );

const accept = InviteRPC.accessHandler("AcceptInvite").pipe(
  Effect.flatMap((handler) =>
    handler({ id: "persisted-invitation" }, {
      headers: Headers.empty,
    } as unknown as Headers.Headers),
  ),
);

describe("invitation acceptance analytics", () => {
  it.effect("correlates both actors and derives latency from persisted invitation creation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* TestClock.setTime(CREATED_AT.getTime() + 86_400_000);
      const result = yield* accept;
      expect(result.invitation.id).toBe("persisted-invitation");
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "workspace_member_accepted",
          distinctId: "accepted-user",
          properties: {
            invitation_id: "persisted-invitation",
            target_member_id: "accepted-member",
            time_to_accept_ms: 86_400_000,
          },
        },
        {
          event: "invite_accepted_for_inviter",
          distinctId: "inviter-user",
          properties: {
            invitation_id: "persisted-invitation",
            target_member_id: "accepted-member",
          },
        },
      ]);
    }).pipe(Effect.provide(InviteRPCLive.pipe(Layer.provideMerge(fixture())))),
  );

  it.effect("accepts invitations when optional timestamp enrichment fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      expect((yield* accept).invitation.id).toBe("persisted-invitation");
      const [event] = yield* posthog.getCapturedEvents;
      expect(event?.event).toBe("workspace_member_accepted");
      expect(event?.properties).toMatchObject({ invitation_id: "persisted-invitation" });
      expect(event?.properties).not.toHaveProperty("time_to_accept_ms");
    }).pipe(Effect.provide(InviteRPCLive.pipe(Layer.provideMerge(fixture(false, true))))),
  );

  it.effect("does not emit acceptance when the authoritative accept fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* Effect.exit(accept);

      expect(result._tag).toBe("Failure");
      expect(yield* posthog.getCaptureAttempts).toEqual([]);
    }).pipe(Effect.provide(InviteRPCLive.pipe(Layer.provideMerge(fixture(true))))),
  );

  it.effect("returns the accepted invitation when analytics delivery fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* posthog.failCaptures;
      expect((yield* accept).invitation.id).toBe("persisted-invitation");
      expect(yield* posthog.getCaptureAttempts).toHaveLength(2);
    }).pipe(Effect.provide(InviteRPCLive.pipe(Layer.provideMerge(fixture())))),
  );
});

const TRANSFORMED_AT = new Date("2026-09-02T00:00:00Z");

const InviteTestApi = HttpApi.make("Api").add(InviteApi);

const inviteInfoFixture = Layer.mergeAll(
  HttpServer.layerContext,
  Layer.succeed(S3Service, {
    getFile: ({ key }: { readonly key: string }) => Effect.succeed(`https://cdn.test/${key}`),
  } as unknown as Context.Tag.Service<typeof S3Service>),
  Layer.succeed(PrismaService, {
    invitation: {
      findUnique: () =>
        Effect.succeed({
          status: "pending",
          expiresAt: new Date("2026-10-01T00:00:00Z"),
          organization: {
            id: "org-1",
            name: "Acme",
            logo: "orgProfiles/org-1/logo.png",
            imageTransformedAt: TRANSFORMED_AT,
          },
          user: { name: "Inviter", email: "inviter@example.com", image: null },
        }),
    },
  } as unknown as Context.Tag.Service<typeof PrismaService>),
);

describe("invitation info", () => {
  it.scoped("carries the organization transform stamp next to its logo", () =>
    Effect.gen(function* () {
      const { handler, dispose } = HttpLayerRouter.toWebHandler(
        HttpLayerRouter.addHttpApi(InviteTestApi).pipe(
          Layer.provide(InviteApiLive),
          Layer.provide(inviteInfoFixture),
        ),
        { disableLogger: true },
      );

      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const response = yield* Effect.promise(() =>
        handler(new Request("http://localhost/invite/invitation-1")),
      );
      const body = yield* Effect.promise(() => response.json());

      expect(response.status).toBe(200);
      expect(body).toMatchObject({
        orgLogo: "https://cdn.test/orgProfiles/org-1/logo.png",
        orgImageTransformedAt: TRANSFORMED_AT.getTime(),
      });
    }),
  );
});
