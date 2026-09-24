import { FetchHttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Duration, Effect, Logger, Option, Schema } from "effect";
import { afterEach, vi } from "vitest";
import { GithubAdapter } from "#services/integrations/adapters/github/index";
import { LinearAdapter } from "#services/integrations/adapters/linear/index";
import {
  graphqlRejected,
  isUnauthenticatedRejection,
  rejectedGrant,
  wrapRequestEffectErrors,
} from "#services/integrations/adapters/utils";

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["GITHUB_OAUTH_APP_CLIENT_ID", "Ov23li.github-oauth-client"],
    ["GITHUB_OAUTH_APP_CLIENT_SECRET", "github-oauth-secret"],
    ["GITHUB_APP_CLIENT_ID", "Iv1.github-client"],
    ["GITHUB_APP_CLIENT_SECRET", "github-secret"],
    ["LINEAR_CLIENT_ID", "linear-client"],
    ["LINEAR_CLIENT_SECRET", "linear-secret"],
  ]),
);

const OAUTH_ONLY_CONFIG = ConfigProvider.fromMap(
  new Map([
    ["GITHUB_OAUTH_APP_CLIENT_ID", "Ov23li.github-oauth-client"],
    ["GITHUB_OAUTH_APP_CLIENT_SECRET", "github-oauth-secret"],
  ]),
);

const REDIRECT_URI = "https://api.reintersect.test/integrations/github/callback";
const PKCE = { verifier: "verifier-value", challenge: "challenge-value" };

const withEnv = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(CONFIG));

const jsonOnce = (body: unknown) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

const GITHUB_SPECIFICS = {
  accessToken: "ghu_old",
  refreshToken: "ghr_old",
  expiresAt: null,
  refreshTokenExpiresAt: null,
  accountId: null,
  login: null,
  tokenType: "bearer",
  revokedAt: null,
};

const LINEAR_SPECIFICS = {
  accessToken: "lin_old",
  refreshToken: "lin_refresh_old",
  expiresAt: null,
  accountId: null,
  email: null,
  scope: "read",
  tokenType: "Bearer",
  revokedAt: null,
};

describe("integration adapters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("sends GitHub through the PKCE authorize endpoint without leaking the secret", () =>
    withEnv(
      Effect.gen(function* () {
        const url = yield* GithubAdapter.buildAuthorizeUrl({
          pkce: PKCE,
          state: "state-value",
          redirectUri: REDIRECT_URI,
        });

        expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
        expect(url.searchParams.get("client_id")).toBe("Ov23li.github-oauth-client");
        expect(url.searchParams.get("scope")).toBe("repo,read:org,read:user");
        expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
        expect(url.searchParams.get("code_challenge_method")).toBe("S256");
        expect(url.searchParams.get("state")).toBe("state-value");
        expect(url.toString()).not.toContain("github-oauth-secret");
        expect(url.toString()).not.toContain("verifier-value");
      }),
    ),
  );

  it.effect("asks Linear for the scopes the toolkit needs as one comma-separated value", () =>
    withEnv(
      Effect.gen(function* () {
        const url = yield* LinearAdapter.buildAuthorizeUrl({
          pkce: PKCE,
          state: "state-value",
          redirectUri: REDIRECT_URI,
        });

        expect(url.origin + url.pathname).toBe("https://linear.app/oauth/authorize");
        expect(url.searchParams.get("response_type")).toBe("code");
        expect(url.searchParams.get("scope")).toBe("read,write,issues:create,comments:create");
        expect(url.searchParams.get("actor")).toBe("user");
      }),
    ),
  );

  it.effect("keeps GitHub's eight-hour expiry and rotated refresh token", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({
          access_token: "ghu_new",
          refresh_token: "ghr_new",
          expires_in: 28_800,
          refresh_token_expires_in: 15_897_600,
          token_type: "bearer",
        });

        const specifics = yield* GithubAdapter.completeCallback({
          grant: {
            code: Option.some("code-value"),
            state: Option.some("state-value"),
            error: Option.none(),
          },
          verifier: PKCE.verifier,
          storedState: "state-value",
          redirectUri: REDIRECT_URI,
        });

        expect(specifics.accessToken).toBe("ghu_new");
        expect(specifics.refreshToken).toBe("ghr_new");
        expect(specifics.expiresAt).toBeInstanceOf(Date);
        expect(specifics.refreshTokenExpiresAt).toBeInstanceOf(Date);
      }),
    ),
  );

  it.effect("rejects a mismatched state before spending the authorization code", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new" });

        const error = yield* GithubAdapter.completeCallback({
          grant: {
            code: Option.some("code-value"),
            state: Option.some("attacker-state"),
            error: Option.none(),
          },
          verifier: PKCE.verifier,
          storedState: "state-value",
          redirectUri: REDIRECT_URI,
        }).pipe(Effect.flip);

        expect(error.cause._tag).toBe("IntegrationStateMismatchCause");
        expect(fetchSpy).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("treats GitHub's HTTP 200 error body as a rejected grant", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({ error: "bad_verification_code", error_description: "The code is incorrect." });

        const error = yield* GithubAdapter.completeCallback({
          grant: {
            code: Option.some("stale-code"),
            state: Option.some("state-value"),
            error: Option.none(),
          },
          verifier: PKCE.verifier,
          storedState: "state-value",
          redirectUri: REDIRECT_URI,
        }).pipe(Effect.flip);

        expect(error.cause._tag).toBe("IntegrationProviderRejectedGrantCause");
      }),
    ),
  );

  it.effect("surfaces a provider error in the callback rather than exchanging a code", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new" });

        const error = yield* LinearAdapter.completeCallback({
          grant: {
            code: Option.none(),
            state: Option.some("state-value"),
            error: Option.some("access_denied"),
          },
          verifier: PKCE.verifier,
          storedState: "state-value",
          redirectUri: REDIRECT_URI,
        }).pipe(Effect.flip);

        expect(error.cause._tag).toBe("IntegrationProviderRejectedGrantCause");
        expect(fetchSpy).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect(
    "does not spend a refresh token while the access token is still comfortably fresh",
    () =>
      withEnv(
        Effect.gen(function* () {
          const fetchSpy = jsonOnce({ access_token: "ghu_new", refresh_token: "ghr_new" });
          const now = yield* Effect.clock.pipe(Effect.andThen((clock) => clock.currentTimeMillis));

          const outcome = yield* GithubAdapter.refreshTokenIfExpired({
            ...GITHUB_SPECIFICS,
            expiresAt: new Date(now + 6 * 60 * 60 * 1000),
          });

          expect(outcome.refreshed).toBe(false);
          expect(outcome.specifics.accessToken).toBe("ghu_old");
          expect(fetchSpy).not.toHaveBeenCalled();
        }),
      ),
  );

  it.effect("refreshes legacy app-flavoured rows with the legacy app client", () =>
    Effect.gen(function* () {
      jsonOnce({ access_token: "ghu_new", refresh_token: "ghr_new" });

      const error = yield* GithubAdapter.refreshTokenIfExpired({
        ...GITHUB_SPECIFICS,
        expiresAt: null,
      }).pipe(Effect.flip);

      expect(error.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
    }).pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(OAUTH_ONLY_CONFIG)),
  );

  it.effect("authorizes new connections with only the OAuth app client configured", () =>
    Effect.gen(function* () {
      const url = yield* GithubAdapter.buildAuthorizeUrl({
        pkce: PKCE,
        state: "state-value",
        redirectUri: REDIRECT_URI,
      });

      expect(url.searchParams.get("client_id")).toBe("Ov23li.github-oauth-client");
    }).pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(OAUTH_ONLY_CONFIG)),
  );

  it.effect("rotates GitHub's refresh token in place once inside the refresh margin", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({
          access_token: "ghu_new",
          refresh_token: "ghr_new",
          expires_in: 28_800,
          refresh_token_expires_in: 15_897_600,
        });
        const now = yield* Effect.clock.pipe(Effect.andThen((clock) => clock.currentTimeMillis));

        const outcome = yield* GithubAdapter.refreshTokenIfExpired({
          ...GITHUB_SPECIFICS,
          expiresAt: new Date(now + 60 * 1000),
        });

        expect(outcome.refreshed).toBe(true);
        expect(outcome.specifics.accessToken).toBe("ghu_new");
        expect(outcome.specifics.refreshToken).toBe("ghr_new");
      }),
    ),
  );

  it.effect("keeps the stored refresh token when Linear's rotation omits a new one", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({ access_token: "lin_new", expires_in: 86_399, scope: ["read", "write"] });

        const outcome = yield* LinearAdapter.refreshTokenIfExpired({
          ...LINEAR_SPECIFICS,
          expiresAt: null,
        });

        expect(outcome.refreshed).toBe(true);
        expect(outcome.specifics.accessToken).toBe("lin_new");
        expect(outcome.specifics.refreshToken).toBe("lin_refresh_old");
        expect(outcome.specifics.scope).toBe("read,write");
      }),
    ),
  );

  it.effect("never refreshes a connection that has no refresh token to spend", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new" });

        const outcome = yield* GithubAdapter.refreshTokenIfExpired({
          ...GITHUB_SPECIFICS,
          refreshToken: "",
          expiresAt: null,
        });

        expect(outcome.refreshed).toBe(false);
        expect(fetchSpy).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("renews a token that is fresh today but expires inside a caller's horizon", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new", refresh_token: "ghr_new" });
        const now = yield* Effect.clock.pipe(Effect.andThen((clock) => clock.currentTimeMillis));

        const outcome = yield* GithubAdapter.refreshTokenIfExpired(
          { ...GITHUB_SPECIFICS, expiresAt: new Date(now + 6 * 60 * 60 * 1000) },
          Duration.hours(8),
        );

        expect(outcome.refreshed).toBe(true);
        expect(outcome.specifics.accessToken).toBe("ghu_new");
        expect(fetchSpy).toHaveBeenCalledOnce();
      }),
    ),
  );

  it.effect("lets a narrow horizon widen nothing, keeping the adapter's own safety margin", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new", refresh_token: "ghr_new" });
        const now = yield* Effect.clock.pipe(Effect.andThen((clock) => clock.currentTimeMillis));

        const outcome = yield* GithubAdapter.refreshTokenIfExpired(
          { ...GITHUB_SPECIFICS, expiresAt: new Date(now + 6 * 60 * 60 * 1000) },
          Duration.minutes(1),
        );

        expect(outcome.refreshed).toBe(false);
        expect(outcome.specifics.accessToken).toBe("ghu_old");
        expect(fetchSpy).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("still refuses to refresh without a refresh token however wide the horizon", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ access_token: "ghu_new" });

        const outcome = yield* GithubAdapter.refreshTokenIfExpired(
          { ...GITHUB_SPECIFICS, refreshToken: "", expiresAt: null },
          Duration.days(30),
        );

        expect(outcome.refreshed).toBe(false);
        expect(fetchSpy).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("renews a Linear token that would expire before the next sweep", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({ access_token: "lin_new", expires_in: 86_399, scope: ["read"] });
        const now = yield* Effect.clock.pipe(Effect.andThen((clock) => clock.currentTimeMillis));

        const outcome = yield* LinearAdapter.refreshTokenIfExpired(
          { ...LINEAR_SPECIFICS, expiresAt: new Date(now + 90 * 60 * 1000) },
          Duration.hours(2),
        );

        expect(outcome.refreshed).toBe(true);
        expect(outcome.specifics.accessToken).toBe("lin_new");
      }),
    ),
  );

  it.effect("maps a GitHub viewer onto the syncable identity columns", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({ id: 4242, login: "octocat" });

        const identity = yield* GithubAdapter.readAccountIdentity(GITHUB_SPECIFICS);

        expect(identity).toStrictEqual({ accountExternalId: "4242", accountLabel: "octocat" });
      }),
    ),
  );

  it.effect("prefers a Linear viewer's email as the connection label", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({
          data: { viewer: { id: "lin_user", name: "Octo", email: "octo@example.test" } },
        });

        const identity = yield* LinearAdapter.readAccountIdentity(LINEAR_SPECIFICS);

        expect(identity).toStrictEqual({
          accountExternalId: "lin_user",
          accountLabel: "octo@example.test",
        });
      }),
    ),
  );
});

describe("integration adapter toolkit mapping", () => {
  it("points each adapter at the Composio toolkit it owns", () => {
    expect(GithubAdapter.composioToolkitSlug).toBe("github");
    expect(LinearAdapter.composioToolkitSlug).toBe("linear");
  });
});

describe("isUnauthenticatedRejection", () => {
  it("recognises the messages a provider sends when it will not accept the token", () => {
    expect(isUnauthenticatedRejection(graphqlRejected("issues", ["Authentication required"]))).toBe(
      true,
    );
    expect(
      isUnauthenticatedRejection(
        graphqlRejected("teams", ["Authentication required, not authenticated"]),
      ),
    ).toBe(true);
    expect(isUnauthenticatedRejection(graphqlRejected("teams", ["Invalid token"]))).toBe(true);
  });

  it("leaves an ordinary rejection alone", () => {
    expect(isUnauthenticatedRejection(graphqlRejected("issues", ["Entity not found"]))).toBe(false);
    expect(isUnauthenticatedRejection(graphqlRejected("issues", []))).toBe(false);
  });

  it("ignores a failure that did not come from the provider's GraphQL API", () => {
    expect(isUnauthenticatedRejection(rejectedGrant("Authentication required"))).toBe(false);
  });
});

const answeredWith = (status: number) => {
  const request = HttpClientRequest.get("https://api.github.com/repos/acme/widget/pulls");

  return Effect.succeed(HttpClientResponse.fromWeb(request, new Response("{}", { status }))).pipe(
    Effect.andThen(HttpClientResponse.filterStatusOk),
    wrapRequestEffectErrors,
    Effect.flip,
  );
};

describe("wrapRequestEffectErrors", () => {
  it.effect("carries the status a provider answered a request with", () =>
    Effect.gen(function* () {
      const unauthorized = yield* answeredWith(401);
      const unavailable = yield* answeredWith(503);

      expect(unauthorized.cause._tag).toBe("IntegrationFailedToExecuteRequestCause");
      expect(unauthorized.cause).toMatchObject({ status: 401 });
      expect(unavailable.cause).toMatchObject({ status: 503 });
    }),
  );

  it.effect("reads a request the provider refused to authenticate as a dead connection", () =>
    Effect.gen(function* () {
      expect(isUnauthenticatedRejection(yield* answeredWith(401))).toBe(true);
      expect(isUnauthenticatedRejection(yield* answeredWith(403))).toBe(false);
      expect(isUnauthenticatedRejection(yield* answeredWith(404))).toBe(false);
      expect(isUnauthenticatedRejection(yield* answeredWith(503))).toBe(false);
    }),
  );
});

const SECRET_BODY = "lin_oauth_a-token-that-must-never-be-logged";

const captureLogs = (logs: Array<unknown>) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ message }) => {
      logs.push(message);
    }),
  );

const mismatchedBody = () => {
  const request = HttpClientRequest.get("https://api.linear.app/graphql");

  return Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      new Response(JSON.stringify(SECRET_BODY), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  ).pipe(
    Effect.andThen(HttpClientResponse.schemaBodyJson(Schema.Struct({ token: Schema.String }))),
    wrapRequestEffectErrors,
    Effect.flip,
  );
};

describe("wrapRequestEffectErrors schema warnings", () => {
  it.effect("never writes the mismatched body into the log", () =>
    Effect.gen(function* () {
      const logs: Array<unknown> = [];

      const error = yield* mismatchedBody().pipe(Effect.provide(captureLogs(logs)));
      const logged = JSON.stringify(logs);

      expect(error.cause._tag).toBe("IntegrationFailedToParseTokenResponseCause");
      expect(logged).toContain("An integration response did not match its schema");
      expect(logged).not.toContain(SECRET_BODY);
      expect(logged).not.toContain("lin_oauth");
    }),
  );
});
