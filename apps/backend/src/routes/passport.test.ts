import type { PrismaError } from "@reintersect/database/effect";
import type { Passport } from "#schema/passport";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { PassportApi } from "#api";
import { PASSPORT_FIXTURE } from "#passport/testFixtures";
import { PassportApiLive } from "#routes/passport";

const state = vi.hoisted(() => ({
  enabled: true,
  compute: undefined as unknown as () => Effect.Effect<Option.Option<Passport>, PrismaError>,
}));

vi.mock("#middleware/index", async () => {
  const [effect, paid] = await Promise.all([
    import("effect"),
    import("#middleware/paid/definition"),
  ]);
  const viewer = new paid.Paid({
    paid: true,
    org: { id: "org_route", name: "Reintersect" },
    member: {
      id: "member_route",
      role: "member",
      userId: "user_route",
      organizationId: "org_route",
      createdAt: new Date(0),
    },
    session: { userId: "user_route", activeOrganizationId: "org_route" },
    user: { id: "user_route", email: "bea@example.com", image: null },
  });

  return {
    CurrentPaid: paid.CurrentPaid,
    PaidMiddlewareLive: effect.Layer.succeed(paid.PaidMiddleware, effect.Effect.succeed(viewer)),
  };
});

vi.mock("#passport/flag", async () => {
  const effect = await import("effect");

  return { passportEnabled: () => effect.Effect.sync(() => state.enabled) };
});

vi.mock("#passport/compute", async () => {
  const effect = await import("effect");

  return { computePassport: () => effect.Effect.suspend(() => state.compute()) };
});

const PassportTestApi = HttpApi.make("Api").add(PassportApi);

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Success<typeof RedisTestLayer>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(PassportTestApi).pipe(
      Layer.provide(PassportApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof PassportApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string) =>
    Effect.promise(async () => {
      const response = await handler(new Request(`http://localhost${path}`), Context.empty());

      return { status: response.status, body: await response.json() };
    });
});

beforeEach(() => {
  state.enabled = true;
  state.compute = () => Effect.succeed(Option.some(PASSPORT_FIXTURE));
});

describe("passport routes", () => {
  it.scopedLive(
    "serves the passport and its eligibility to an eligible member",
    Effect.fn(function* () {
      const request = yield* makeClient;

      const passport = yield* request("/passport");
      const eligibility = yield* request("/passport/eligibility");

      expect(passport).toStrictEqual({ status: 200, body: PASSPORT_FIXTURE });
      expect(eligibility).toStrictEqual({ status: 200, body: { eligible: true } });
    }, Effect.provide(RedisTestLayer)),
  );

  it.scopedLive(
    "answers 404 disabled and ineligible while the flag is off",
    Effect.fn(function* () {
      const request = yield* makeClient;

      state.enabled = false;

      const passport = yield* request("/passport");
      const eligibility = yield* request("/passport/eligibility");

      expect(passport).toStrictEqual({
        status: 404,
        body: { _tag: "PassportUnavailableError", reason: "disabled" },
      });
      expect(eligibility).toStrictEqual({ status: 200, body: { eligible: false } });
    }, Effect.provide(RedisTestLayer)),
  );

  it.scopedLive(
    "answers 404 not eligible when the member has too little to show",
    Effect.fn(function* () {
      const request = yield* makeClient;

      state.compute = () => Effect.succeed(Option.none());

      const passport = yield* request("/passport");
      const eligibility = yield* request("/passport/eligibility");

      expect(passport).toStrictEqual({
        status: 404,
        body: { _tag: "PassportUnavailableError", reason: "not_eligible" },
      });
      expect(eligibility).toStrictEqual({ status: 200, body: { eligible: false } });
    }, Effect.provide(RedisTestLayer)),
  );

  it.scopedLive(
    "answers 502 when the database cannot be read",
    Effect.fn(function* () {
      const request = yield* makeClient;

      state.compute = () =>
        Effect.fail(
          new PrismaConnectionError({ cause: {} as never, operation: "findMany", model: "Member" }),
        );

      const passport = yield* request("/passport");
      const eligibility = yield* request("/passport/eligibility");

      expect(passport).toStrictEqual({
        status: 502,
        body: { _tag: "DbError", message: "The passport could not be read" },
      });
      expect(eligibility).toStrictEqual({
        status: 502,
        body: { _tag: "DbError", message: "The passport could not be read" },
      });
    }, Effect.provide(RedisTestLayer)),
  );
});
