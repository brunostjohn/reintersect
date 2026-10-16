import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer, Redacted } from "effect";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { backendUrl } from "#utils/appUrl";
import { AppBundleInvalidError, AppVersionNotDeployableError } from "./errors";
import { AppRuntime } from "./runtime";
import {
  APP_ID,
  BUNDLE,
  BUNDLE_SHA,
  CLIENT_ID,
  COMPAT_DATE,
  emptyCloudflare,
  type FakeCloudflare,
  type FakeVersionRow,
  fakeCloudflare,
  fakeRuntimePrisma,
  ORG_ID,
  SIGNING_SECRET,
  VERSION_ID,
  versionRow,
} from "./testFixtures";

interface RuntimeLayerOptions {
  readonly cloudflare: FakeCloudflare;
  readonly versions?: ReadonlyArray<FakeVersionRow>;
  readonly stage?: string;
}

const runtimeLayer = ({
  cloudflare,
  versions = [versionRow()],
  stage = "dev",
}: RuntimeLayerOptions) =>
  AppRuntime.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        fakeCloudflare(cloudflare),
        fakeRuntimePrisma({ versions }),
        AppSecretsEncryptionTestLayer,
      ),
    ),
    Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])))),
  );

describe("AppRuntime", () => {
  it.effect("deploys a published version with its production env, tags and tail consumer", () => {
    const cloudflare = emptyCloudflare();

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      const deployment = yield* runtime.deployVersion(VERSION_ID);
      const [upload] = cloudflare.scripts;

      expect(deployment).toEqual({
        appId: APP_ID,
        organizationId: ORG_ID,
        versionId: VERSION_ID,
        versionNumber: 3,
        script: `app_${APP_ID}_v3`,
      });
      expect(upload).toMatchObject({
        namespace: "apps-staging",
        script: `app_${APP_ID}_v3`,
        bundle: BUNDLE,
        compatibilityDate: COMPAT_DATE,
        tags: [`app-${APP_ID}`, `ws-${ORG_ID}`, `version-${VERSION_ID}`],
        tailConsumer: "reintersect-app-gateway-staging",
      });
      expect(
        upload?.bindings.map(({ name, value, secret }) => [name, Redacted.value(value), secret]),
      ).toEqual([
        ["VERCEL_TOKEN", "vercel-secret", true],
        ["TEAM", "launch", false],
        ["REINTERSECT_BASE_URL", backendUrl, false],
        ["REINTERSECT_HOSTED", "1", false],
        ["REINTERSECT_APP_CLIENT_ID", CLIENT_ID, false],
        ["REINTERSECT_APP_SIGNING_SECRET", SIGNING_SECRET, true],
      ]);
    }).pipe(Effect.provide(runtimeLayer({ cloudflare })));
  });

  it.effect("targets the production namespaces, bucket and gateway in production", () => {
    const cloudflare = emptyCloudflare();

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      yield* runtime.deployVersion(VERSION_ID);
      yield* runtime.uploadBundle(BUNDLE);
      yield* runtime.kill({ organizationId: ORG_ID });

      expect(cloudflare.scripts[0]).toMatchObject({
        namespace: "apps-prod",
        tailConsumer: "reintersect-app-gateway-production",
      });
      expect(cloudflare.uploads[0]).toMatchObject({ bucket: "app-bundles", sha: BUNDLE_SHA });
      expect(cloudflare.deletions).toEqual([{ namespace: "apps-prod", tag: `ws-${ORG_ID}` }]);
      expect(runtime.previewUrl("preview1")).toBe(
        "https://dispatch.reintersect.app/p/preview1/reintersect",
      );
    }).pipe(Effect.provide(runtimeLayer({ cloudflare, stage: "production" })));
  });

  it.effect("refuses versions it cannot host before touching Cloudflare", () => {
    const cloudflare = emptyCloudflare();
    const versions = [
      versionRow({ id: "selfHosted", app: { ...versionRow().app, hosting: "SelfHosted" } }),
      versionRow({ id: "archived", app: { ...versionRow().app, archivedAt: new Date(0) } }),
      versionRow({ id: "preview", status: "Preview" }),
      versionRow({ id: "bundleless", bundleSha: null }),
    ];

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      const failures = yield* Effect.forEach(
        ["missing", "selfHosted", "archived", "preview", "bundleless"],
        (versionId) => runtime.deployVersion(versionId).pipe(Effect.flip),
      );

      expect(failures).toEqual([
        new AppVersionNotDeployableError({ versionId: "missing", reason: "NotFound" }),
        new AppVersionNotDeployableError({ versionId: "selfHosted", reason: "NotHosted" }),
        new AppVersionNotDeployableError({ versionId: "archived", reason: "Archived" }),
        new AppVersionNotDeployableError({ versionId: "preview", reason: "Preview" }),
        new AppVersionNotDeployableError({ versionId: "bundleless", reason: "MissingBundle" }),
      ]);
      expect(cloudflare.scripts).toEqual([]);
    }).pipe(Effect.provide(runtimeLayer({ cloudflare, versions })));
  });

  it.effect("refuses a stored bundle whose digest does not match the version", () => {
    const cloudflare = emptyCloudflare();

    cloudflare.bundles.set(BUNDLE_SHA, new TextEncoder().encode("tampered"));

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      const exit = yield* runtime.deployVersion(VERSION_ID).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new AppBundleInvalidError({ reason: "DigestMismatch" })));
      expect(cloudflare.scripts).toEqual([]);
    }).pipe(Effect.provide(runtimeLayer({ cloudflare })));
  });

  it.effect("stores bundles by content digest and rejects empty or oversized bundles", () => {
    const cloudflare = emptyCloudflare();

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      const stored = yield* runtime.uploadBundle(BUNDLE);
      const empty = yield* runtime.uploadBundle(new Uint8Array()).pipe(Effect.flip);
      const oversized = yield* runtime
        .uploadBundle(new Uint8Array(10 * 1024 * 1024 + 1))
        .pipe(Effect.flip);

      expect(stored).toEqual({ sha: BUNDLE_SHA });
      expect(cloudflare.uploads).toEqual([
        { bucket: "app-bundles-staging", sha: BUNDLE_SHA, bytes: BUNDLE },
      ]);
      expect([empty, oversized]).toEqual([
        new AppBundleInvalidError({ reason: "Empty" }),
        new AppBundleInvalidError({ reason: "TooLarge" }),
      ]);
    }).pipe(Effect.provide(runtimeLayer({ cloudflare })));
  });

  it.effect("kills an app's published scripts and redeploys only its live versions", () => {
    const cloudflare = emptyCloudflare();
    const versions = [
      versionRow(),
      versionRow({ id: "version0", number: 2, status: "Superseded" }),
      versionRow({ id: "preview", number: 4, status: "Preview" }),
    ];

    return Effect.gen(function* () {
      const runtime = yield* AppRuntime;

      yield* runtime.kill({ appId: APP_ID });
      const redeployed = yield* runtime.redeployApp(APP_ID);

      expect(cloudflare.deletions).toEqual([{ namespace: "apps-staging", tag: `app-${APP_ID}` }]);
      expect(redeployed.map(({ script }) => script)).toEqual([
        `app_${APP_ID}_v3`,
        `app_${APP_ID}_v2`,
      ]);
    }).pipe(Effect.provide(runtimeLayer({ cloudflare, versions })));
  });
});
