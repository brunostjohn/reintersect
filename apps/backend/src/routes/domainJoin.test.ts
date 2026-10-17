import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { CurrentSessionAndUser, SessionAndUser } from "#middleware/auth/definition";
import { DomainJoinRPCLive } from "#routes/domainJoin";
import { DomainJoinRPC } from "#rpc";
import { BetterAuth } from "#services/index";
import { dismissDomainJoinOffer } from "#workspaceDomains/joinOffer";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const SESSION_EMAIL = "owner@acme.test";

type TestHandler<A> = (
  input: A,
  options: { readonly headers: Headers.Headers },
) => Effect.Effect<unknown, { readonly _tag: string }>;

const session = new SessionAndUser({
  session: { userId: BRUNO_USER_ID },
  user: { id: BRUNO_USER_ID, email: SESSION_EMAIL },
});

const stubBetterAuth = Layer.succeed(BetterAuth, {
  session: {
    get: () => Effect.succeed({ session: session.session, user: session.user }),
  },
  organisation: {
    setActive: () => Effect.void,
  },
} as unknown as BetterAuth);

const run = <A, E, R>(effect: Effect.Effect<A, E, R>) => {
  const base = createServerTestLayer({ seed: true });
  const services = Layer.mergeAll(
    base,
    RedisKeyValueStoreLayer.pipe(Layer.provide(base)),
    stubBetterAuth,
  );
  const handlers = DomainJoinRPCLive.pipe(Layer.provide(services));

  return effect.pipe(
    Effect.provide(Layer.mergeAll(handlers, services)),
    Effect.provideService(CurrentSessionAndUser, session),
  );
};

const call = <A>(name: Parameters<typeof DomainJoinRPC.accessHandler>[0], payload: A) =>
  DomainJoinRPC.accessHandler(name).pipe(
    Effect.flatMap((handler) =>
      (handler as never as TestHandler<A>)(payload, { headers: Headers.empty }),
    ),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.match(exit, {
    onFailure: (cause) => Option.getOrNull(Cause.failureOption(cause)),
    onSuccess: () => null,
  });

describe("DomainJoinRPC", () => {
  it.effect(
    "records the dismissal against the signed-in user",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const dismissed = yield* call("DismissDomainJoinOffer", {
        organizationId: REINTERSECT_ORG_ID,
      });

      const dismissals = yield* db.workspaceDomainJoinDismissal.findMany({
        select: { userId: true, organizationId: true },
      });
      const captured = yield* posthog.getCapturedEvents;

      expect(dismissed).toStrictEqual({ dismissed: true });
      expect(dismissals).toStrictEqual([
        { userId: BRUNO_USER_ID, organizationId: REINTERSECT_ORG_ID },
      ]);
      expect(captured).toMatchObject([
        {
          event: "domain_join_offer_dismissed",
          distinctId: BRUNO_USER_ID,
          groups: { organization: REINTERSECT_ORG_ID },
          properties: { target_workspace_id: REINTERSECT_ORG_ID },
        },
      ]);
    }, run),
    { timeout: 30_000 },
  );

  it.effect(
    "clears an existing dismissal for the signed-in user",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* dismissDomainJoinOffer({
        organizationId: REINTERSECT_ORG_ID,
        userId: BRUNO_USER_ID,
      });

      const restored = yield* call("RestoreDomainJoinOffer", {
        organizationId: REINTERSECT_ORG_ID,
      });

      const dismissals = yield* db.workspaceDomainJoinDismissal.findMany({ select: { id: true } });
      const captured = yield* posthog.getCapturedEvents;

      expect(restored).toStrictEqual({ restored: true });
      expect(dismissals).toStrictEqual([]);
      expect(captured).toMatchObject([
        {
          event: "domain_join_offer_dismissal_cleared",
          distinctId: BRUNO_USER_ID,
          groups: { organization: REINTERSECT_ORG_ID },
          properties: { target_workspace_id: REINTERSECT_ORG_ID },
        },
      ]);
    }, run),
    { timeout: 30_000 },
  );

  it.effect(
    "reports success when the caller has nothing dismissed",
    Effect.fn(function* () {
      const restored = yield* call("RestoreDomainJoinOffer", {
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(restored).toStrictEqual({ restored: true });
    }, run),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses to join a workspace that is not offering the caller a place",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      yield* db.member.updateMany({
        where: { organizationId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        data: { deactivated: true },
      });

      const exit = yield* call("AcceptDomainJoinOffer", {
        organizationId: REINTERSECT_ORG_ID,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(failureOf(exit)).toMatchObject({
        _tag: "DomainJoinUnavailable",
        organizationId: REINTERSECT_ORG_ID,
      });
    }, run),
    { timeout: 30_000 },
  );
});
