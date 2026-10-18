import type { ReintersectAppInboundLookup } from "@reintersect/api/apps/runtime";
import type { InboundRoute, InboundTargetLookup } from "#types";
import { Cache, Data, Duration, Effect, Either, Exit, Option } from "effect";
import { BackendCallbacks } from "#callbacks";
import { invokeScript } from "#dispatch";
import { AppNotFound } from "#errors";
import { forwardedRequest, invocationLimits } from "#forward";
import { invokeBundle } from "#loader";
import { BackendEnv, backendBindingsOf, RuntimeEnv } from "#platform";

const INBOUND_TARGET_TTL = Duration.seconds(60);

const INBOUND_CACHE_CAPACITY = 1000;

export class InboundTargets extends Effect.Service<InboundTargets>()("AppRuntime/InboundTargets", {
  effect: Effect.gen(function* () {
    const callbacks = yield* BackendCallbacks;

    const cache = yield* Cache.makeWith({
      capacity: INBOUND_CACHE_CAPACITY,
      lookup: ({ backend, lookup }: InboundTargetLookup) =>
        callbacks.inboundTarget(lookup).pipe(Effect.provideService(BackendEnv, backend)),
      timeToLive: (exit) => (Exit.isSuccess(exit) ? INBOUND_TARGET_TTL : Duration.zero),
    });

    return {
      resolve: Effect.fn("appRuntime.inbound.resolve")(function* (
        lookup: ReintersectAppInboundLookup,
      ) {
        const env = yield* BackendEnv;

        return yield* cache.get(
          Data.struct({ backend: backendBindingsOf(env), lookup: Data.struct(lookup) }),
        );
      }),
    };
  }),
}) {}

export const handleInbound = Effect.fn("appRuntime.inbound")(function* (
  request: Request,
  route: InboundRoute,
) {
  const env = yield* RuntimeEnv;
  const targets = yield* InboundTargets;

  const resolved = yield* targets.resolve(
    route._tag === "InboundApp" ? { appId: route.appId } : { slug: route.slug },
  );
  const target = yield* resolved.pipe(
    Option.filter((found) => route._tag === "InboundSlug" || found.appId === route.appId),
    Either.fromOption(() => new AppNotFound()),
  );

  yield* Effect.annotateCurrentSpan({ "app.id": target.appId, "app.version": target.versionId });

  const identity = { appId: target.appId, installId: null, versionId: target.versionId };
  const limits = invocationLimits(route.path);
  const outbound = { ...identity, egressHosts: target.egressHosts };
  const forwarded = forwardedRequest({ request, path: route.path, ingress: "inbound", identity });

  return yield* Option.match(Option.fromNullable(target.bundle), {
    onNone: () =>
      invokeScript({
        namespace: env.APPS,
        script: target.script,
        limits,
        outbound,
        request: forwarded,
      }),
    onSome: (bundle) =>
      invokeBundle({
        target: { ...outbound, bundle },
        env: Effect.flatMap(BackendCallbacks, (callbacks) => callbacks.versionEnv({ ...identity })),
        limits,
        outbound,
        request: forwarded,
      }),
  });
});
