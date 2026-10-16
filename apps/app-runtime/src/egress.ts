import type { ReintersectAppEgressCredentialsRequest } from "@reintersect/api/apps/runtime";
import type { EgressParams } from "#target";
import type { CredentialLookup } from "#types";
import { FetchHttpClient } from "@effect/platform";
import {
  REINTERSECT_APP_INSTALL_REQUEST_HEADER,
  REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS,
  ReintersectAppRuntimeIdSchema,
} from "@reintersect/api/apps/runtime";
import { Cache, Data, Duration, Effect, Exit, Option, Schema } from "effect";
import { BackendCallbacks } from "#callbacks";
import { EgressDenied, EgressInstallRequestInvalid, EgressUpstreamFailed } from "#errors";
import { egressDenial, normalizedHost } from "#network";
import { BackendEnv, backendBindingsOf } from "#platform";
import { errorResponse } from "#responses";

const CREDENTIAL_CACHE_CAPACITY = 1000;

const NO_HEADERS: Readonly<Record<string, string>> = {};

export class EgressCredentials extends Effect.Service<EgressCredentials>()(
  "AppRuntime/EgressCredentials",
  {
    effect: Effect.gen(function* () {
      const callbacks = yield* BackendCallbacks;

      const cache = yield* Cache.makeWith({
        capacity: CREDENTIAL_CACHE_CAPACITY,
        lookup: ({ backend, request }: CredentialLookup) =>
          callbacks.egressCredentials(request).pipe(Effect.provideService(BackendEnv, backend)),
        timeToLive: (exit) =>
          Exit.match(exit, {
            onFailure: () => Duration.zero,
            onSuccess: ({ ttlSeconds }) =>
              Duration.seconds(
                Math.min(ttlSeconds, REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS),
              ),
          }),
      });

      return {
        headersFor: Effect.fn("appRuntime.egress.credentials")(function* (
          request: ReintersectAppEgressCredentialsRequest,
        ) {
          const env = yield* BackendEnv;

          const issued = yield* cache.get(
            Data.struct({ backend: backendBindingsOf(env), request: Data.struct(request) }),
          );

          return issued.headers;
        }),
      };
    }),
  },
) {}

const requestedInstall = (request: Request) =>
  Option.fromNullable(request.headers.get(REINTERSECT_APP_INSTALL_REQUEST_HEADER)).pipe(
    Effect.transposeMapOption((value) =>
      Schema.decodeUnknown(ReintersectAppRuntimeIdSchema)(value).pipe(
        Effect.mapError(() => new EgressInstallRequestInvalid()),
      ),
    ),
  );

const egressFetch = Effect.fn("appRuntime.egress")(function* (
  request: Request,
  params: EgressParams,
) {
  const env = yield* BackendEnv;
  const fetch = yield* FetchHttpClient.Fetch;
  const credentials = yield* EgressCredentials;

  const url = new URL(request.url);
  const host = normalizedHost(url.hostname);
  const apiHost = normalizedHost(new URL(env.APP_RUNTIME_BACKEND_URL).hostname);
  const denial = egressDenial({ url, egressHosts: params.egressHosts, apiHost });

  if (Option.isSome(denial)) return yield* new EgressDenied({ reason: denial.value });

  const scope = {
    installId: params.installId,
    appId: params.appId,
    versionId: params.versionId,
    host,
  };
  const injected = yield* Effect.if(host === apiHost, {
    onTrue: () =>
      requestedInstall(request).pipe(
        Effect.flatMap((requested) =>
          credentials.headersFor(
            Option.match(requested, {
              onNone: () => scope,
              onSome: (requestedInstallId) => ({ ...scope, requestedInstallId }),
            }),
          ),
        ),
      ),
    onFalse: () => Effect.succeed(NO_HEADERS),
  });
  const stripped = new Set([
    REINTERSECT_APP_INSTALL_REQUEST_HEADER,
    ...Object.keys(injected).map((name) => name.toLowerCase()),
  ]);
  const headers = new Headers([
    ...[...request.headers].filter(([name]) => !stripped.has(name)),
    ...Object.entries(injected),
  ]);

  return yield* Effect.tryPromise({
    try: (signal) => fetch(new Request(request, { headers, redirect: "manual", signal })),
    catch: () => new EgressUpstreamFailed(),
  });
});

export const egressResponse = (request: Request, params: EgressParams) =>
  egressFetch(request, params).pipe(
    Effect.catchTags({
      EgressDenied: ({ reason }) =>
        Effect.logWarning("Blocked app egress", {
          appId: params.appId,
          installId: params.installId,
          host: new URL(request.url).hostname,
          reason,
        }).pipe(Effect.as(errorResponse(403, "egress_denied"))),
      BackendUnavailable: () =>
        Effect.logWarning("Egress credentials unavailable", { appId: params.appId }).pipe(
          Effect.as(errorResponse(502, "egress_credentials_unavailable")),
        ),
      RuntimeKeyMalformed: ({ variable }) =>
        Effect.logError("Runtime key is malformed", { variable }).pipe(
          Effect.as(errorResponse(500, "runtime_misconfigured")),
        ),
      EgressInstallRequestInvalid: () =>
        Effect.succeed(errorResponse(400, "install_request_invalid")),
      EgressUpstreamFailed: () => Effect.succeed(errorResponse(502, "egress_upstream_failed")),
    }),
  );
