import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Layer, Option, Redacted, TestClock } from "effect";
import {
  DeployTokenExchangeFailedError,
  OidcTokenRejectedError,
  OidcTokenUnavailableError,
  PreviewOnlyDeployError,
  RepositoryUntrustedError,
} from "./errors";
import { issueDeployToken } from "./exchange";
import { DEPLOY_TOKEN, fakeHttp, fakeToolkit, ID_TOKEN } from "./testFixtures";

const BASE_URL = "https://api.reintersect.com";

const production = { appId: "app_1", baseUrl: BASE_URL, target: "production" } as const;

const issuedFor = (previewOnly: boolean) => ({
  status: 200,
  body: {
    appId: "app_1",
    deployToken: DEPLOY_TOKEN,
    expiresAt: "2026-10-05T10:15:00.000Z",
    previewOnly,
  },
});

const issued = issuedFor(false);

const apiError = (status: number, body: Record<string, unknown>) => ({
  status,
  body: { path: [], ...body },
});

describe("issueDeployToken", () => {
  it.effect("exchanges the GitHub OIDC token for a masked deploy token", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp(() => issued);

    return Effect.gen(function* () {
      const token = yield* issueDeployToken(production);

      expect(Redacted.value(token)).toBe(DEPLOY_TOKEN);
      expect(toolkit.record.audiences).toEqual([BASE_URL]);
      expect(toolkit.record.secrets).toEqual([ID_TOKEN, DEPLOY_TOKEN]);
      expect(http.requests).toEqual([
        {
          method: "POST",
          url: `${BASE_URL}/v0/apps/deploy-tokens/oidc`,
          json: { appId: "app_1", token: ID_TOKEN },
        },
      ]);
      expect(toolkit.record.logs.join("\n")).not.toContain(DEPLOY_TOKEN);
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("fails when production was asked for but the token can only deploy previews", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp(() => issuedFor(true));

    return Effect.gen(function* () {
      const refused = yield* issueDeployToken(production).pipe(Effect.exit);
      const preview = yield* issueDeployToken({ ...production, target: "preview" });

      expect(refused).toEqual(Exit.fail(new PreviewOnlyDeployError()));
      expect(Redacted.value(preview)).toBe(DEPLOY_TOKEN);
      expect(toolkit.record.secrets).toEqual([ID_TOKEN, DEPLOY_TOKEN, ID_TOKEN, DEPLOY_TOKEN]);
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("fails before calling Reintersect when GitHub issues no OIDC token", () => {
    const toolkit = fakeToolkit({ idToken: Option.none() });
    const http = fakeHttp(() => issued);

    return Effect.gen(function* () {
      const exit = yield* issueDeployToken(production).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(
          new OidcTokenUnavailableError({
            detail: "Unable to get ACTIONS_ID_TOKEN_REQUEST_URL env variable",
          }),
        ),
      );
      expect(http.requests).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("maps an untrusted repository to its own error", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp(() =>
      apiError(403, {
        _tag: "ReintersectAppOidcUntrustedError",
        message: "This repository can't deploy this app.",
        repository: "acme/release-gate",
      }),
    );

    return Effect.gen(function* () {
      const exit = yield* issueDeployToken(production).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(
          new RepositoryUntrustedError({ appId: "app_1", repository: "acme/release-gate" }),
        ),
      );
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("passes the server's reason through when it rejects the OIDC token", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp(() =>
      apiError(401, {
        _tag: "ReintersectAppOidcTokenInvalidError",
        message: "The token's audience must be https://api.reintersect.com.",
      }),
    );

    return Effect.gen(function* () {
      const exit = yield* issueDeployToken(production).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(
          new OidcTokenRejectedError({
            detail: "The token's audience must be https://api.reintersect.com.",
          }),
        ),
      );
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("retries a temporarily unavailable exchange", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp((_request, attempt) =>
      attempt === 0
        ? apiError(503, {
            _tag: "ReintersectApiServiceUnavailableError",
            message: "Try again shortly.",
          })
        : issued,
    );

    return Effect.gen(function* () {
      const fiber = yield* issueDeployToken(production).pipe(Effect.fork);

      yield* TestClock.adjust("1 minute");

      const token = yield* Fiber.join(fiber);

      expect(Redacted.value(token)).toBe(DEPLOY_TOKEN);
      expect(http.requests).toHaveLength(2);
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });

  it.effect("gives up after the bounded retries", () => {
    const toolkit = fakeToolkit();
    const http = fakeHttp(() =>
      apiError(503, {
        _tag: "ReintersectApiServiceUnavailableError",
        message: "Try again shortly.",
      }),
    );

    return Effect.gen(function* () {
      const fiber = yield* issueDeployToken(production).pipe(Effect.exit, Effect.fork);

      yield* TestClock.adjust("1 minute");

      const exit = yield* Fiber.join(fiber);

      expect(exit).toEqual(
        Exit.fail(
          new DeployTokenExchangeFailedError({ baseUrl: BASE_URL, detail: "Try again shortly." }),
        ),
      );
      expect(http.requests).toHaveLength(3);
    }).pipe(Effect.provide(Layer.merge(toolkit.layer, http.layer)));
  });
});
