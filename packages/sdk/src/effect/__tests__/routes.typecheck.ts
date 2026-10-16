// @effect-diagnostics missingEffectError:off
import type { Equal, Expect } from "#app/__tests__/expect";
import type { FetchHandler } from "#app/appTypes";
import { defineRoute as defineAsyncRoute } from "@reintersect/sdk/app";
import {
  type AppMissingServices,
  createReintersectApp,
  defineRoute,
  provide,
  secret,
} from "@reintersect/sdk/effect/app";
import { Context, Effect, Layer, type Redacted } from "effect";

class Builds extends Context.Tag("Builds")<Builds, { readonly latest: Effect.Effect<string> }>() {}

const latest = defineRoute({
  method: "GET",
  path: "/builds/:branch",
  env: { CI_TOKEN: secret() },
  handler: function* ({ env, params, reintersect }) {
    const builds = yield* Builds;
    const _params: Expect<Equal<typeof params, { readonly branch: string }>> = true;
    const _env: Expect<Equal<typeof env.CI_TOKEN, Redacted.Redacted<string>>> = true;
    // @ts-expect-error the route declares no scopes, so the client cannot notify
    reintersect.forInstall("inst_1").notifications.send({ memberId: "m", text: "t" });

    return new Response(yield* builds.latest);
  },
});

export const unprovided = createReintersectApp({
  name: "Builds",
  env: { CI_TOKEN: secret() },
}).addRoute(latest);

export type ServicesCheck = Expect<Equal<typeof unprovided.fetch, AppMissingServices<Builds>>>;

export const provided = provide(
  unprovided,
  Layer.succeed(Builds, { latest: Effect.succeed("v1") }),
);

export type ProvidedCheck = Expect<Equal<typeof provided.fetch, FetchHandler>>;

const asyncRoute = defineAsyncRoute({
  method: "GET",
  path: "/plain",
  handler: () => new Response(),
});

// @ts-expect-error pieces from @reintersect/sdk/app cannot join an Effect app
createReintersectApp({ name: "Mixed" }).addRoute(asyncRoute);

const typedFailure = defineRoute({
  method: "GET",
  path: "/typed-failure",
  handler: function* () {
    yield* Effect.fail("boom");
    return new Response();
  },
});

export type InferredRouteErrors = Expect<Equal<(typeof typedFailure)["~errors"], string>>;
