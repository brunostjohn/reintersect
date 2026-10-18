import type { ReintersectAppDispatchTarget } from "@reintersect/api/apps/runtime";
import type { EgressParams } from "#target";
import type { DispatchRoute, InvocationLimits } from "#types";
import { ReintersectAppDispatchTargetHeaderSchema } from "@reintersect/api/apps/runtime";
import { Effect, Either, Match, Option, Predicate, Schema } from "effect";
import { BackendCallbacks } from "#callbacks";
import { AppNotFound, AppUnavailable, DispatchTargetInvalid } from "#errors";
import { forwardedRequest, invocationLimits } from "#forward";
import { invokeBundle } from "#loader";
import { RuntimeEnv } from "#platform";
import { importHmacKey, verifyDispatch } from "#signature";

interface InvokeScriptOptions {
  readonly namespace: DispatchNamespace;
  readonly script: string;
  readonly limits: InvocationLimits;
  readonly outbound: EgressParams;
  readonly request: Request;
}

const MISSING_SCRIPT_PREFIX = "Worker not found";

const isMissingScript = (error: unknown) =>
  Predicate.isError(error) && error.message.startsWith(MISSING_SCRIPT_PREFIX);

export const invokeScript = ({
  namespace,
  script,
  limits,
  outbound,
  request,
}: InvokeScriptOptions) =>
  Effect.tryPromise({
    try: () => namespace.get(script, {}, { limits, outbound: { ...outbound } }).fetch(request),
    catch: (error) => (isMissingScript(error) ? new AppNotFound() : new AppUnavailable()),
  });

const targetsRoute = (target: ReintersectAppDispatchTarget, route: DispatchRoute) =>
  route._tag === "Install"
    ? target.kind === "published" && target.installId === route.installId
    : target.kind === "previewBundle" && target.previewId === route.previewId;

export const handleDispatch = Effect.fn("appRuntime.dispatch")(function* (
  request: Request,
  route: DispatchRoute,
) {
  const env = yield* RuntimeEnv;

  const key = yield* importHmacKey("APP_DISPATCH_HMAC_KEY", env.APP_DISPATCH_HMAC_KEY);
  const verified = yield* verifyDispatch(key, request);
  const target = yield* Schema.decodeEither(ReintersectAppDispatchTargetHeaderSchema)(
    verified.target,
  ).pipe(Either.mapLeft(() => new DispatchTargetInvalid()));

  if (!targetsRoute(target, route)) return yield* new DispatchTargetInvalid();

  yield* Effect.annotateCurrentSpan({
    "app.id": target.appId,
    "app.install": target.installId,
    "app.version": target.versionId,
    "app.target": target.kind,
  });

  const forwarded = forwardedRequest({
    request,
    path: route.path,
    ingress: "dispatch",
    identity: target,
  });
  const limits = invocationLimits(route.path);
  const outbound = {
    installId: target.installId,
    appId: target.appId,
    versionId: target.versionId,
    egressHosts: target.egressHosts,
  };

  return yield* Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      published: ({ script, bundle }) =>
        Option.match(Option.fromNullable(bundle), {
          onNone: () =>
            invokeScript({ namespace: env.APPS, script, limits, outbound, request: forwarded }),
          onSome: (loaded) =>
            invokeBundle({
              target: { ...outbound, bundle: loaded },
              env: Effect.flatMap(BackendCallbacks, (callbacks) =>
                callbacks.versionEnv({
                  appId: target.appId,
                  versionId: target.versionId,
                  installId: target.installId,
                }),
              ),
              limits,
              outbound,
              request: forwarded,
            }),
        }),
      previewBundle: ({ previewId, bundleSha, compatibilityDate, envDigest }) =>
        invokeBundle({
          target: { ...outbound, bundle: { bundleSha, compatibilityDate, envDigest } },
          env: Effect.flatMap(BackendCallbacks, (callbacks) =>
            callbacks.previewEnv({ previewId, appId: target.appId, installId: target.installId }),
          ),
          limits,
          outbound,
          request: forwarded,
        }),
    }),
  );
});
