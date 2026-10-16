import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, TestClock } from "effect";
import { vi } from "vitest";
import { ReintersectAppConfigurationError } from "#app/errors";
import { InstallAuth } from "#app/handlerClient";
import { ReintersectAppTransport } from "#client/auth";
import { ReintersectAppClient } from "#client/effect";
import { makeEffectHandlerClient } from "#client/handler";
import { Launch, pushApp } from "./fixtures";
import { apiError, BASE_URL, fakeHttp, wireBlock } from "./harness";

const isMint = (input: unknown) => String(input).endsWith("/access-tokens");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const expiryOf = (mint: number) =>
  new Date(mint === 1 ? Duration.toMillis(Duration.minutes(10)) : mint * 3_600_000).toISOString();

interface Wire {
  readonly status: number;
  readonly body: unknown;
}

const tokenFetch = (mints: ReadonlyArray<Wire> = [], calls: ReadonlyArray<Wire> = []) => {
  const fetchImplementation = vi.fn<typeof fetch>();

  return fetchImplementation.mockImplementation((input) => {
    const recorded = fetchImplementation.mock.calls;
    const mint = recorded.filter(([called]) => isMint(called)).length;
    const reply = isMint(input)
      ? (mints[mint - 1] ?? {
          status: 200,
          body: { token: `reiapp_${mint}`, expires_at: expiryOf(mint) },
        })
      : (calls[recorded.length - mint - 1] ?? { status: 200, body: wireBlock() });

    return Promise.resolve(json(reply.status, reply.body));
  });
};

const authorizationsOf = (fetchImplementation: ReturnType<typeof tokenFetch>) =>
  fetchImplementation.mock.calls
    .filter(([input]) => !isMint(input))
    .map(([, init]) => Reflect.get(init?.headers ?? {}, "authorization"));

const credentialsClient = ReintersectAppClient.make(pushApp, {
  installId: "inst_1",
  baseUrl: BASE_URL,
  clientCredentials: { clientId: "client_1", clientSecret: "shh" },
});

describe("install tokens through the shared minter", () => {
  it.effect("mints once for concurrent calls and refreshes before the token expires", () => {
    const fetchImplementation = tokenFetch();

    return Effect.gen(function* () {
      const client = yield* credentialsClient;

      yield* Effect.all(
        Array.from({ length: 3 }, () => client.blocks.get(Launch, "blk_1")),
        { concurrency: "unbounded" },
      );
      yield* TestClock.adjust(Duration.minutes(7));
      yield* client.blocks.get(Launch, "blk_1");
      yield* TestClock.adjust(Duration.minutes(2));
      yield* client.blocks.get(Launch, "blk_1");

      expect(fetchImplementation.mock.calls.filter(([input]) => isMint(input))).toHaveLength(2);
      expect(authorizationsOf(fetchImplementation)).toEqual([
        "Bearer reiapp_1",
        "Bearer reiapp_1",
        "Bearer reiapp_1",
        "Bearer reiapp_1",
        "Bearer reiapp_2",
      ]);
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, fetchImplementation),
    );
  });

  it.effect("does not cache a failed exchange", () => {
    const fetchImplementation = tokenFetch([
      { status: 503, body: apiError("ReintersectApiServiceUnavailableError") },
    ]);

    return Effect.gen(function* () {
      const client = yield* credentialsClient;

      const failed = yield* Effect.flip(client.blocks.get(Launch, "blk_1"));
      const recovered = yield* client.blocks.get(Launch, "blk_1");

      expect(failed).toMatchObject({
        _tag: "ReintersectAppInstallTokenError",
        reason: "Unreachable",
        status: 503,
      });
      expect(recovered.id).toBe("blk_1");
      expect(authorizationsOf(fetchImplementation)).toEqual(["Bearer reiapp_2"]);
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, fetchImplementation),
    );
  });

  it.effect("surfaces the install leaves Reintersect answers the exchange with", () => {
    const mintFailure = (status: number, body: unknown) => {
      const fetchImplementation = tokenFetch([{ status, body }]);

      return Effect.flatMap(credentialsClient, (client) =>
        Effect.flip(client.blocks.get(Launch, "blk_1")),
      ).pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.Fetch, fetchImplementation),
      );
    };

    return Effect.gen(function* () {
      const missing = yield* mintFailure(
        404,
        apiError("ReintersectAppInstallNotFoundError", { installId: "inst_1" }),
      );
      const revoked = yield* mintFailure(
        403,
        apiError("ReintersectAppInstallRevokedError", { installId: "inst_1" }),
      );
      const limited = yield* mintFailure(429, apiError("ReintersectApiRateLimitExceededError"));
      const badClient = yield* mintFailure(401, {
        ...apiError("ReintersectAppOAuthInvalidClientError"),
        error: "invalid_client",
        error_description: "Unknown client.",
      });

      expect(missing).toMatchObject({
        _tag: "ReintersectAppInstallNotFoundError",
        installId: "inst_1",
      });
      expect(revoked).toMatchObject({
        _tag: "ReintersectAppInstallRevokedError",
        installId: "inst_1",
      });
      expect(limited._tag).toBe("ReintersectApiRateLimitExceededError");
      expect(badClient).toMatchObject({
        _tag: "ReintersectAppInstallTokenError",
        reason: "Rejected",
        status: 401,
      });
    });
  });

  it.effect("forgets a cached install token when Reintersect answers 401", () => {
    const fetchImplementation = tokenFetch(
      [],
      [
        { status: 200, body: wireBlock() },
        { status: 401, body: apiError("ReintersectAppTokenInvalidError") },
      ],
    );

    return Effect.gen(function* () {
      const client = yield* credentialsClient;

      yield* client.blocks.get(Launch, "blk_1");
      const rejected = yield* Effect.flip(client.blocks.get(Launch, "blk_1"));
      yield* client.blocks.get(Launch, "blk_1");

      expect(rejected._tag).toBe("ReintersectAppTokenInvalidError");
      expect(fetchImplementation.mock.calls.filter(([input]) => isMint(input))).toHaveLength(2);
      expect(authorizationsOf(fetchImplementation)).toEqual([
        "Bearer reiapp_1",
        "Bearer reiapp_1",
        "Bearer reiapp_2",
      ]);
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, fetchImplementation),
    );
  });

  it.effect("surfaces missing app credentials as a configuration error without a request", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(() => ({ status: 200, body: wireBlock() }));
      const client = makeEffectHandlerClient({
        installId: "inst_1",
        baseUrl: BASE_URL,
        auth: InstallAuth.ClientCredentials({
          accessToken: Effect.fail(
            new ReintersectAppConfigurationError({
              message: "reintersect.forInstall needs app credentials.",
              variable: "REINTERSECT_APP_CLIENT_SECRET",
            }),
          ),
          invalidate: Effect.void,
        }),
      });

      const error = yield* client.blocks
        .get(Launch, "blk_1")
        .pipe(Effect.provideService(ReintersectAppTransport, host.client), Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectAppConfigurationError",
        variable: "REINTERSECT_APP_CLIENT_SECRET",
      });
      expect(yield* host.requests).toHaveLength(0);
    }),
  );
});
