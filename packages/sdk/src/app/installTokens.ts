import type { InstallAccessToken } from "./handlerClient";
import { FetchHttpClient, HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { ReintersectAppApi, ReintersectAppInstallIdSchema } from "@reintersect/api/apps";
import { Cache, Clock, Data, Duration, Effect, Exit, Option, Redacted, Schema } from "effect";
import { ReintersectAppInstallTokenError } from "./errors";

const ACCESS_TOKEN_TTL = Duration.minutes(55);
const ACCESS_TOKEN_REFRESH_MARGIN = Duration.minutes(2);
const ACCESS_TOKEN_TIMEOUT = Duration.seconds(10);
const ACCESS_TOKEN_CAPACITY = 1024;

export interface AppCredentials {
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
}

export class InstallTokenKey extends Data.Class<
  AppCredentials & { readonly baseUrl: string; readonly installId: string }
> {}

const tokenError = (reason: ReintersectAppInstallTokenError["reason"], status?: number) =>
  new ReintersectAppInstallTokenError({
    message: "Reintersect did not issue an install token.",
    reason,
    ...(status === undefined ? {} : { status }),
  });

const mintingClient = Effect.flatMap(
  Effect.serviceOption(HttpClient.HttpClient),
  Option.match({
    onSome: Effect.succeed,
    onNone: () => HttpClient.HttpClient.pipe(Effect.provide(FetchHttpClient.layer)),
  }),
);

const mintAccessToken = Effect.fn("ReintersectApp.mintInstallToken")(
  function* ({ baseUrl, installId, clientId, clientSecret }: InstallTokenKey) {
    const http = yield* mintingClient;

    const valid = yield* Effect.filterOrFail(
      Effect.succeed(installId),
      Schema.is(ReintersectAppInstallIdSchema),
      () => tokenError("Rejected"),
    );
    const installs = yield* HttpApiClient.group(ReintersectAppApi, {
      group: "installs",
      baseUrl,
      httpClient: http.pipe(
        HttpClient.mapRequest(HttpClientRequest.basicAuth(clientId, clientSecret)),
      ),
    });
    const issued = yield* installs.createAccessToken({ path: { installId: valid } });

    return {
      token: Redacted.make(issued.token),
      expiresAt: issued.expires_at,
    } satisfies InstallAccessToken;
  },
  Effect.timeoutFail({
    duration: ACCESS_TOKEN_TIMEOUT,
    onTimeout: () => tokenError("Unreachable"),
  }),
  Effect.catchTags({
    ReintersectAppOAuthInvalidClientError: () => Effect.fail(tokenError("Rejected", 401)),
    ReintersectApiInvalidRequestError: () => Effect.fail(tokenError("Rejected", 400)),
    ReintersectApiInternalServerError: () => Effect.fail(tokenError("Unreachable", 500)),
    ReintersectApiServiceUnavailableError: () => Effect.fail(tokenError("Unreachable", 503)),
    ReintersectApiUnknownError: ({ status }) => Effect.fail(tokenError("Unreachable", status)),
    RequestError: () => Effect.fail(tokenError("Unreachable")),
    ResponseError: ({ reason, response }) =>
      Effect.fail(
        reason === "StatusCode"
          ? tokenError("Rejected", response.status)
          : tokenError("InvalidResponse"),
      ),
    ParseError: () => Effect.fail(tokenError("InvalidResponse")),
    HttpApiDecodeError: () => Effect.fail(tokenError("InvalidResponse")),
  }),
);

export const makeInstallTokens = Effect.map(
  Cache.makeWith({
    capacity: ACCESS_TOKEN_CAPACITY,
    lookup: mintAccessToken,
    timeToLive: (exit) => (Exit.isSuccess(exit) ? ACCESS_TOKEN_TTL : Duration.zero),
  }),
  (cache) => {
    const lookup = (key: InstallTokenKey) =>
      cache.get(key).pipe(Effect.tapError(() => cache.invalidate(key)));

    return {
      get: Effect.fn("ReintersectApp.installToken")(function* (key: InstallTokenKey) {
        const cached = yield* lookup(key);
        const now = yield* Clock.currentTimeMillis;

        if (cached.expiresAt.getTime() - now > Duration.toMillis(ACCESS_TOKEN_REFRESH_MARGIN))
          return cached;

        yield* cache.invalidate(key);
        return yield* lookup(key);
      }),
      invalidate: (key: InstallTokenKey) => cache.invalidate(key),
    };
  },
);

export type InstallTokens = Effect.Effect.Success<typeof makeInstallTokens>;
