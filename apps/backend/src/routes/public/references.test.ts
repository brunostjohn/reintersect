import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import { ReintersectAppReferencesApi } from "@reintersect/api/apps";
import { AppTokenIssuer } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { AppTokenIssuerTestLayer } from "#apps/install/testFixtures";
import {
  ReferencesTestLayer,
  seedDeployApp,
  seedDeployReference,
} from "#apps/references/testFixtures";
import { ReintersectAppInstallMiddlewareLive } from "#public/auth/appPrincipal";
import { ReintersectAppReferencesApiLive } from "./references";

const ReferencesTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppReferencesApi)
  .addError(ReintersectApiInvalidRequestError);

const ReferencesRoutes = HttpLayerRouter.addHttpApi(ReferencesTestApi).pipe(
  Layer.provide(ReintersectAppReferencesApiLive),
  Layer.provide(ReintersectAppInstallMiddlewareLive.pipe(Layer.provide(AppTokenIssuerTestLayer))),
  Layer.provide(HttpServer.layerContext),
);

type RouteServices = Exclude<
  Layer.Layer.Context<typeof ReferencesRoutes>,
  HttpLayerRouter.HttpRouter
>;

const makeHandler = Effect.gen(function* () {
  const services = yield* Effect.context<RouteServices>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    ReferencesRoutes.pipe(Layer.provide(Layer.succeedContext(services))),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (method: string, path: string, token: string, body: unknown) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request(`http://backend.test${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      const text = await response.text();

      return { status: response.status, body: text.length === 0 ? null : JSON.parse(text) };
    });
});

describe("app references API", () => {
  it.scopedLive("pushes fields to a stored reference and revalidates declared kinds only", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const principal = yield* seedDeployApp;
      const { token } = yield* Effect.flatMap(AppTokenIssuer, (issuer) =>
        issuer.issueInstallToken(principal),
      ).pipe(Effect.provide(AppTokenIssuerTestLayer));

      const unseen = yield* send("PUT", "/v0/references", token, {
        kind: "deployment",
        externalId: "dpl_1",
        version: 4,
        fields: { summary: "Ready" },
      });

      yield* seedDeployReference(principal.appId);

      const pushed = yield* send("PUT", "/v0/references", token, {
        kind: "deployment",
        externalId: "dpl_1",
        version: 4,
        fields: { summary: "Ready" },
      });
      const unknownKind = yield* send("PUT", "/v0/references", token, {
        kind: "incident",
        externalId: "inc_1",
        version: 1,
        fields: { summary: "Paged" },
      });
      const revalidated = yield* send("POST", "/v0/references/revalidate", token, {
        kind: "deployment",
        externalId: "dpl_1",
      });

      expect(unseen).toStrictEqual({ status: 200, body: { applied: false, version: 4 } });
      expect(pushed).toStrictEqual({ status: 200, body: { applied: true, version: 4 } });
      expect(unknownKind).toMatchObject({
        status: 422,
        body: { _tag: "ReintersectAppReferenceKindUnknownError", kind: "incident" },
      });
      expect(revalidated.status).toBe(202);
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );
});
