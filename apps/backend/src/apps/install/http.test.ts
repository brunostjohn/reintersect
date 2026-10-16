import type { RateLimiter } from "@effect/experimental";
import { Headers, HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import { ReintersectAppInstallsApi, ReintersectAppOAuthApi } from "@reintersect/api/apps";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { type AppSecretsEncryption, AppTokenIssuer } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { ADMIN, actingAs } from "#apps/registry/testFixtures";
import { authenticateAppInstallToken } from "#public/auth/appPrincipal";
import { ReintersectAppClientMiddlewareLive } from "./client";
import { AppInstallsRPCLive } from "./handlers";
import { ReintersectAppInstallsApiLive } from "./installsApi";
import { ReintersectAppOAuthApiLive } from "./oauthApi";
import { AppInstallsRPC } from "./rpc";
import {
  CLIENT_SECRET,
  CODE_VERIFIER,
  codeFrom,
  InstallTestLayer,
  installLink,
  REDIRECT_URI,
  seedInstallableApp,
} from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({ integrationsEnabled: () => Effect.succeed(true) }));

const OAuthTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppOAuthApi)
  .add(ReintersectAppInstallsApi)
  .addError(ReintersectApiInvalidRequestError);

const ORIGIN = "http://backend.test";

const makeHandler = Effect.gen(function* () {
  const services = yield* Effect.context<
    PrismaService | AppTokenIssuer | AppSecretsEncryption | RateLimiter.RateLimiter
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(OAuthTestApi).pipe(
      Layer.provide(Layer.mergeAll(ReintersectAppOAuthApiLive, ReintersectAppInstallsApiLive)),
      Layer.provide(ReintersectAppClientMiddlewareLive),
      Layer.provide(Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext)),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (request: Request) =>
    Effect.promise(async () => {
      const response = await handler(request);

      return {
        status: response.status,
        cacheControl: response.headers.get("cache-control"),
        body: await response.json(),
      };
    });
});

const tokenForm = (clientId: string, code: string) =>
  new Request(`${ORIGIN}/v0/apps/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: CODE_VERIFIER,
      client_id: clientId,
      client_secret: Redacted.value(CLIENT_SECRET),
    }),
  });

const accessTokenRequest = (installId: string, credentials: string) =>
  new Request(`${ORIGIN}/v0/apps/installs/${installId}/access-tokens`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(credentials).toString("base64")}` },
  });

describe("app install HTTP endpoints", () => {
  it.scopedLive(
    "exchange a code by form post, then mint install tokens with client credentials",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const issuer = yield* AppTokenIssuer;

        const send = yield* makeHandler;
        const { app } = yield* seedInstallableApp();
        const approve = yield* AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
          Effect.provide(AppInstallsRPCLive.pipe(Layer.provideMerge(actingAs(ADMIN)))),
        );
        const { installId, redirectUrl } = yield* approve(
          { ...installLink(app.clientId), config: {} },
          Headers.empty,
        );
        const code = codeFrom(redirectUrl);
        const secret = Redacted.value(CLIENT_SECRET);

        const exchanged = yield* send(tokenForm(app.clientId, code));
        const replayed = yield* send(tokenForm(app.clientId, code));
        const minted = yield* send(accessTokenRequest(installId, `${app.clientId}:${secret}`));
        const wrongSecret = yield* send(accessTokenRequest(installId, `${app.clientId}:racs_no`));
        const principal = yield* authenticateAppInstallToken({
          db,
          issuer,
          token: Redacted.make(minted.body.token),
        });

        expect(exchanged).toStrictEqual({
          status: 200,
          cacheControl: "no-store",
          body: { install_id: installId, workspace_id: REINTERSECT_ORG_ID, scope: "replies:write" },
        });
        expect(replayed).toMatchObject({
          status: 400,
          cacheControl: "no-store",
          body: { _tag: "ReintersectAppOAuthInvalidGrantError", error: "invalid_grant" },
        });
        expect(minted.status).toBe(200);
        expect(minted.cacheControl).toBe("no-store");
        expect(minted.body.token).toMatch(/^reiapp_/);
        expect(Date.parse(minted.body.expires_at)).toBeGreaterThan(Date.now());
        expect(wrongSecret).toMatchObject({
          status: 401,
          body: { _tag: "ReintersectAppOAuthInvalidClientError", error: "invalid_client" },
        });
        expect(principal).toMatchObject({ kind: "install", installId, scopes: ["replies:write"] });
      }).pipe(Effect.provide(InstallTestLayer)),
  );
});
