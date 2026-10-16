import type { AppDeliveryContext } from "#services/apps/delivery/types";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppDispatchTargetHeaderSchema } from "@reintersect/api/apps/runtime";
import { ConfigProvider, Effect, Exit, Layer, Schema } from "effect";
import { AppHostedRuntimeUnavailableError } from "#services/apps/delivery/errors";
import { AppHostedRoutes } from "#services/apps/delivery/seams";
import { encodeAppDispatchTarget } from "#services/apps/delivery/target";
import { AppHostedRoutesLive } from "./routes";
import {
  APP_ID,
  BUNDLE_SHA,
  COMPAT_DATE,
  type FakeVersionRow,
  fakeRuntimePrisma,
  INSTALL_ID,
  ORG_ID,
  VERSION_ID,
  versionRow,
} from "./testFixtures";

const context = (version: Partial<AppDeliveryContext["version"]> = {}): AppDeliveryContext => ({
  app: {
    id: APP_ID,
    slug: "launchpad",
    hosting: "Hosted",
    endpointUrl: null,
    archivedAt: null,
    ownerMemberId: null,
  },
  install: {
    id: INSTALL_ID,
    organizationId: ORG_ID,
    kind: "Workspace",
    status: "Active",
    scopes: [],
    deliveryDisabledAt: null,
  },
  version: {
    id: VERSION_ID,
    number: 3,
    status: "Published",
    bundleSha: BUNDLE_SHA,
    compatDate: COMPAT_DATE,
    ...version,
  },
});

const routesLayer = (versions: ReadonlyArray<FakeVersionRow>, stage = "production") =>
  AppHostedRoutesLive.pipe(
    Layer.provide(fakeRuntimePrisma({ versions })),
    Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])))),
  );

const decodeLikeWorker = Schema.decodeUnknownSync(ReintersectAppDispatchTargetHeaderSchema, {
  onExcessProperty: "error",
});

describe("AppHostedRoutesLive", () => {
  it.effect("routes published versions through the install path with the version's egress", () =>
    Effect.gen(function* () {
      const routes = yield* AppHostedRoutes;

      const route = yield* routes.resolve(context());

      expect(route).toEqual({
        url: `https://dispatch.reintersect.app/i/${INSTALL_ID}/reintersect`,
        target: {
          v: 1,
          kind: "published",
          appId: APP_ID,
          installId: INSTALL_ID,
          versionId: VERSION_ID,
          script: `app_${APP_ID}_v3`,
          egressHosts: ["api.vercel.com", "*.example.com"],
        },
      });
      expect(decodeLikeWorker(encodeAppDispatchTarget(route.target))).toEqual(route.target);
    }).pipe(Effect.provide(routesLayer([versionRow()]))),
  );

  it.effect("loads preview versions from their bundle with a digest of the preview env", () =>
    Effect.gen(function* () {
      const routes = yield* AppHostedRoutes;

      const route = yield* routes.resolve(context({ status: "Preview" }));

      expect(route.url).toBe(
        `https://dispatch.staging.reintersect.app/p/${VERSION_ID}/reintersect`,
      );
      expect(route.target).toMatchObject({
        v: 1,
        kind: "previewBundle",
        versionId: VERSION_ID,
        previewId: VERSION_ID,
        bundleSha: BUNDLE_SHA,
        compatibilityDate: COMPAT_DATE,
      });
      expect(route.target).toHaveProperty(
        "envDigest",
        expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      );
      expect(decodeLikeWorker(encodeAppDispatchTarget(route.target))).toEqual(route.target);
    }).pipe(Effect.provide(routesLayer([versionRow({ status: "Preview" })], "dev"))),
  );

  it.effect("reports the hosted runtime unavailable for targets the dispatcher would reject", () =>
    Effect.gen(function* () {
      const routes = yield* AppHostedRoutes;

      const unavailable = Exit.fail(new AppHostedRuntimeUnavailableError({ appId: APP_ID }));

      expect(yield* routes.resolve(context()).pipe(Effect.exit)).toEqual(unavailable);
      expect(
        yield* routes.resolve(context({ status: "Preview", bundleSha: null })).pipe(Effect.exit),
      ).toEqual(unavailable);
    }).pipe(
      Effect.provide(routesLayer([versionRow({ manifest: { egressHosts: ["API.Vercel.com"] } })])),
    ),
  );
});
