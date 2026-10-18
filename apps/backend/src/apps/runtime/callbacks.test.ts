import type { ReintersectAppRuntimeTailEntry } from "@reintersect/api/apps/runtime";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  ReintersectAppEgressCredentialsSchema,
  ReintersectAppInboundTargetSchema,
  ReintersectAppRuntimeEnvSchema,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import {
  type AppSecretsEncryption,
  AppTokenIssuer,
  previewWebhookSecrets,
} from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Array, Context, Effect, Layer, Redacted, Schema } from "effect";
import {
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
} from "#apps/registry/testFixtures";
import { AppRuntimeCallbackRoutes } from "./routes";
import {
  BUNDLE_SHA,
  RUNTIME_KEYS,
  recordingLogs,
  SIGNING_SECRET,
  seedHostedApp,
  seedHostedVersion,
  workerCallback,
} from "./testFixtures";

const decodeExactly = <A, I>(schema: Schema.Schema<A, I>, response: Response) =>
  Effect.promise(() => response.json()).pipe(
    Effect.flatMap((json) => Schema.decodeUnknown(schema)(json, { onExcessProperty: "error" })),
  );

const IssuerLayer = AppTokenIssuer.Default.pipe(
  Layer.provide(Layer.setConfigProvider(RUNTIME_KEYS)),
);

const callbackClient = Effect.gen(function* () {
  const services = yield* Effect.context<PrismaService | AppSecretsEncryption>();

  const stored: Array<ReintersectAppRuntimeTailEntry> = [];
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    AppRuntimeCallbackRoutes.pipe(
      Layer.provideMerge(Layer.merge(Layer.succeedContext(services), recordingLogs(stored))),
      Layer.provide(Layer.setConfigProvider(RUNTIME_KEYS)),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    stored,
    send: (request: Promise<Request>) =>
      Effect.promise(() => request.then((ready) => handler(ready, Context.empty()))),
  };
});

const tailEntry = (appId: string): ReintersectAppRuntimeTailEntry => ({
  deliveryId: "delivery1",
  appId,
  installId: null,
  versionId: "version1",
  scriptName: `app_${appId}_v1`,
  outcome: "exception",
  eventTimestamp: 1_790_000_000_000,
  cpuTime: 3,
  wallTime: 9,
  truncated: false,
  logs: [{ level: "error", timestamp: 1_790_000_000_001, message: "boom" }],
  exceptions: [],
  droppedLogs: 0,
});

describe("app runtime callbacks", () => {
  it.scopedLive("injects a fresh install token only for the Reintersect API host", () =>
    Effect.gen(function* () {
      const issuer = yield* AppTokenIssuer;
      const client = yield* callbackClient;
      const app = yield* seedHostedApp();
      const version = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      const credentialsFor = (installId: string | null, host: string) =>
        client.send(
          workerCallback({
            endpoint: "egress-credentials",
            payload: { installId, appId: app.id, versionId: version.id, host },
          }),
        );

      const api = yield* credentialsFor(install.id, "localhost");
      const issued = yield* decodeExactly(ReintersectAppEgressCredentialsSchema, api);
      const thirdParty = yield* credentialsFor(install.id, "api.vercel.com");
      const inbound = yield* credentialsFor(null, "localhost");
      const unknown = yield* client.send(
        workerCallback({
          endpoint: "egress-credentials",
          payload: {
            installId: install.id,
            appId: "missing",
            versionId: version.id,
            host: "localhost",
          },
        }),
      );

      const bearer = issued.headers.authorization?.replace(/^Bearer /, "") ?? "";
      const subject = yield* issuer.verifyInstallToken(bearer);

      expect(api.status).toBe(200);
      expect(api.headers.get("cache-control")).toBe("no-store");
      expect(Object.keys(issued.headers)).toEqual(["authorization"]);
      expect(issued.ttlSeconds).toBe(60);
      expect(subject).toMatchObject({ installId: install.id, appId: app.id });
      expect(yield* decodeExactly(ReintersectAppEgressCredentialsSchema, thirdParty)).toEqual({
        headers: {},
        ttlSeconds: 60,
      });
      expect(yield* decodeExactly(ReintersectAppEgressCredentialsSchema, inbound)).toEqual({
        headers: {},
        ttlSeconds: 60,
      });
      expect(unknown.status).toBe(404);
    }).pipe(Effect.provide(Layer.merge(RegistryTestLayer, IssuerLayer))),
  );

  it.scopedLive("injects a requested install's token only for an active install of the app", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const issuer = yield* AppTokenIssuer;

      const client = yield* callbackClient;
      const app = yield* seedHostedApp();
      const other = yield* seedHostedApp("other-app");
      const version = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const otherVersion = yield* seedHostedVersion({
        appId: other.id,
        number: 1,
        status: "Published",
      });
      const delivering = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const requested = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "DevMember",
        scopes: ["blocks:write"],
      });
      const foreign = yield* seedRegistryInstall({
        appId: other.id,
        versionId: otherVersion.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      const credentialsFor = (payload: object) =>
        client
          .send(
            workerCallback({
              endpoint: "egress-credentials",
              payload: { appId: app.id, versionId: version.id, host: "localhost", ...payload },
            }),
          )
          .pipe(
            Effect.flatMap((response) =>
              decodeExactly(ReintersectAppEgressCredentialsSchema, response),
            ),
          );
      const subjectOf = ({ headers }: typeof ReintersectAppEgressCredentialsSchema.Type) =>
        issuer.verifyInstallToken(headers.authorization?.replace(/^Bearer /, "") ?? "");

      const fromDelivery = yield* credentialsFor({
        installId: delivering.id,
        requestedInstallId: requested.id,
      });
      const fromInbound = yield* credentialsFor({
        installId: null,
        requestedInstallId: requested.id,
      });
      const thirdParty = yield* credentialsFor({
        installId: delivering.id,
        requestedInstallId: requested.id,
        host: "api.vercel.com",
      });
      const refused = yield* Effect.all([
        credentialsFor({ installId: delivering.id, requestedInstallId: foreign.id }),
        credentialsFor({ installId: null, requestedInstallId: "missing" }),
      ]);
      const malformed = yield* client.send(
        workerCallback({
          endpoint: "egress-credentials",
          payload: {
            installId: null,
            appId: app.id,
            versionId: version.id,
            host: "localhost",
            requestedInstallId: "a b",
          },
        }),
      );

      yield* db.appInstall.update({ where: { id: requested.id }, data: { status: "Suspended" } });

      const suspended = yield* credentialsFor({
        installId: delivering.id,
        requestedInstallId: requested.id,
      });

      expect(yield* subjectOf(fromDelivery)).toMatchObject({
        installId: requested.id,
        appId: app.id,
        scopes: ["blocks:write"],
      });
      expect(fromDelivery.ttlSeconds).toBe(60);
      expect(yield* subjectOf(fromInbound)).toMatchObject({ installId: requested.id });
      expect(thirdParty).toEqual({ headers: {}, ttlSeconds: 60 });
      expect([...refused, suspended]).toEqual(
        Array.makeBy(3, () => ({ headers: {}, ttlSeconds: 0 })),
      );
      expect(malformed.status).toBe(400);
    }).pipe(Effect.provide(Layer.merge(RegistryTestLayer, IssuerLayer))),
  );

  it.scopedLive("issues install tokens only to the version the install runs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const issuer = yield* AppTokenIssuer;

      const client = yield* callbackClient;
      const app = yield* seedHostedApp();
      const other = yield* seedHostedApp("other-app");
      const published = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });
      const preview = yield* seedHostedVersion({ appId: app.id, number: 2, status: "Preview" });
      const pullRequest = yield* seedHostedVersion({ appId: app.id, number: 3, status: "Preview" });
      const foreignVersion = yield* seedHostedVersion({
        appId: other.id,
        number: 1,
        status: "Published",
      });
      const workspace = yield* seedRegistryInstall({
        appId: app.id,
        versionId: published.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const dev = yield* seedRegistryInstall({
        appId: app.id,
        versionId: preview.id,
        kind: "DevMember",
        scopes: ["blocks:write"],
      });

      yield* db.appVersion.update({
        where: { id: pullRequest.id },
        data: {
          createdVia: "GithubOidc",
          createdByMemberId: null,
          githubRepository: "acme/launchpad",
          githubRef: "refs/pull/7/merge",
          githubSha: "a".repeat(40),
        },
      });

      const send = (payload: object) =>
        client.send(
          workerCallback({
            endpoint: "egress-credentials",
            payload: { appId: app.id, host: "localhost", installId: null, ...payload },
          }),
        );
      const credentialsFor = (payload: object) =>
        send(payload).pipe(
          Effect.flatMap((response) =>
            decodeExactly(ReintersectAppEgressCredentialsSchema, response),
          ),
        );
      const installOf = ({ headers }: typeof ReintersectAppEgressCredentialsSchema.Type) =>
        issuer
          .verifyInstallToken(headers.authorization?.replace(/^Bearer /, "") ?? "")
          .pipe(Effect.map(({ installId }) => installId));
      const withheld = { headers: {}, ttlSeconds: 0 };

      const publishedDelivery = yield* credentialsFor({
        versionId: published.id,
        installId: workspace.id,
      });
      const publishedInbound = yield* credentialsFor({
        versionId: published.id,
        requestedInstallId: workspace.id,
      });
      const previewDelivery = yield* credentialsFor({ versionId: preview.id, installId: dev.id });
      const previewRefusals = yield* Effect.all([
        credentialsFor({
          versionId: preview.id,
          installId: dev.id,
          requestedInstallId: workspace.id,
        }),
        credentialsFor({ versionId: preview.id, installId: workspace.id }),
        credentialsFor({ versionId: pullRequest.id, requestedInstallId: workspace.id }),
        credentialsFor({ versionId: pullRequest.id, installId: dev.id }),
        credentialsFor({ versionId: published.id, requestedInstallId: dev.id }),
      ]);

      yield* db.appInstall.update({
        where: { id: dev.id },
        data: { versionId: pullRequest.id },
      });

      const pullRequestDelivery = yield* credentialsFor({
        versionId: pullRequest.id,
        installId: dev.id,
      });
      const stalePreview = yield* credentialsFor({ versionId: preview.id, installId: dev.id });

      yield* db.appInstall.update({
        where: { id: workspace.id },
        data: { versionId: pullRequest.id },
      });

      const workspaceOnPreview = yield* credentialsFor({
        versionId: pullRequest.id,
        installId: workspace.id,
      });
      const unknownVersions = yield* Effect.all([
        send({ versionId: "missing", installId: dev.id }),
        send({ versionId: foreignVersion.id, installId: dev.id }),
      ]);

      expect(yield* installOf(publishedDelivery)).toBe(workspace.id);
      expect(yield* installOf(publishedInbound)).toBe(workspace.id);
      expect(yield* installOf(previewDelivery)).toBe(dev.id);
      expect(yield* installOf(pullRequestDelivery)).toBe(dev.id);
      expect([...previewRefusals, stalePreview, workspaceOnPreview]).toEqual(
        Array.makeBy(7, () => withheld),
      );
      expect(unknownVersions.map(({ status }) => status)).toEqual([404, 404]);
    }).pipe(Effect.provide(Layer.merge(RegistryTestLayer, IssuerLayer))),
  );

  it.scopedLive("rejects callbacks with the wrong key, a stale timestamp or a swapped body", () =>
    Effect.gen(function* () {
      const client = yield* callbackClient;

      const payload = { installId: null, appId: "app1", versionId: "version1", host: "localhost" };
      const statusOf = (request: Promise<Request>) =>
        client.send(request).pipe(Effect.map(({ status }) => status));

      const statuses = yield* Effect.all([
        statusOf(
          workerCallback({
            endpoint: "egress-credentials",
            payload,
            key: Buffer.alloc(32, 9).toString("base64"),
          }),
        ),
        statusOf(
          workerCallback({ endpoint: "egress-credentials", payload, nowMs: Date.now() - 600_000 }),
        ),
        statusOf(
          workerCallback({
            endpoint: "egress-credentials",
            payload,
            sentBody: JSON.stringify({ ...payload, appId: "app2" }),
          }),
        ),
        statusOf(
          workerCallback({
            endpoint: "egress-credentials",
            payload: { ...payload, extra: true },
          }),
        ),
      ]);

      expect(statuses).toEqual([401, 401, 401, 400]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.scopedLive("resolves inbound routes by slug or app id to the published script", () =>
    Effect.gen(function* () {
      const client = yield* callbackClient;
      const app = yield* seedHostedApp();
      const selfHosted = yield* seedRegistryApp({ slug: "self-hosted" });

      yield* seedHostedVersion({ appId: app.id, number: 1, status: "Superseded" });
      const published = yield* seedHostedVersion({
        appId: app.id,
        number: 2,
        status: "Published",
        egressHosts: ["api.vercel.com", "*.example.com"],
      });
      yield* seedHostedVersion({ appId: app.id, number: 3, status: "Preview" });

      const lookup = (payload: object) =>
        client.send(workerCallback({ endpoint: "inbound-target", payload }));

      const bySlug = yield* lookup({ slug: "launchpad" });
      const byId = yield* lookup({ appId: app.id });
      const expected = {
        appId: app.id,
        versionId: published.id,
        script: `app_${app.id}_v2`,
        egressHosts: ["api.vercel.com", "*.example.com"],
      };

      expect(yield* decodeExactly(ReintersectAppInboundTargetSchema, bySlug)).toEqual(expected);
      expect(yield* decodeExactly(ReintersectAppInboundTargetSchema, byId)).toEqual(expected);
      expect((yield* lookup({ slug: "unknown-app" })).status).toBe(404);
      expect((yield* lookup({ slug: selfHosted.slug })).status).toBe(404);
      expect((yield* lookup({ slug: "launchpad", appId: app.id })).status).toBe(400);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.scopedLive(
    "serves the preview env with a preview signing secret for a preview cold load",
    () =>
      Effect.gen(function* () {
        const client = yield* callbackClient;
        const app = yield* seedHostedApp();
        const preview = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Preview" });
        const published = yield* seedHostedVersion({
          appId: app.id,
          number: 2,
          status: "Published",
        });
        const install = yield* seedRegistryInstall({
          appId: app.id,
          versionId: preview.id,
          kind: "DevMember",
          scopes: [],
        });
        const onPublished = yield* seedRegistryInstall({
          appId: app.id,
          versionId: published.id,
          kind: "Workspace",
          scopes: [],
        });

        const envFor = (previewId: string, installId = install.id) =>
          client.send(
            workerCallback({
              endpoint: "preview-env",
              payload: { previewId, appId: app.id, installId },
            }),
          );

        const loaded = yield* decodeExactly(
          ReintersectAppRuntimeEnvSchema,
          yield* envFor(preview.id),
        );
        const [previewSecret] = yield* previewWebhookSecrets([Redacted.make(SIGNING_SECRET)]);

        expect(loaded).toEqual({
          env: {
            TEAM: "preview",
            REINTERSECT_BASE_URL: backendUrl,
            REINTERSECT_HOSTED: "1",
            REINTERSECT_APP_CLIENT_ID: "rac_launchpad",
            REINTERSECT_APP_SIGNING_SECRET: Redacted.value(previewSecret),
          },
        });
        expect(Redacted.value(previewSecret)).not.toBe(SIGNING_SECRET);
        expect((yield* envFor(published.id)).status).toBe(404);
        expect((yield* envFor(preview.id, onPublished.id)).status).toBe(404);
      }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.scopedLive(
    "serves the production env to a published version that runs from its bundle, and only to it",
    () =>
      Effect.gen(function* () {
        const client = yield* callbackClient;
        const app = yield* seedHostedApp();
        const superseded = yield* seedHostedVersion({
          appId: app.id,
          number: 1,
          status: "Superseded",
        });
        const published = yield* seedHostedVersion({
          appId: app.id,
          number: 2,
          status: "Published",
        });
        const preview = yield* seedHostedVersion({ appId: app.id, number: 3, status: "Preview" });
        const install = yield* seedRegistryInstall({
          appId: app.id,
          versionId: published.id,
          kind: "Workspace",
          scopes: [],
        });

        const envFor = (versionId: string, installId: string | null) =>
          client.send(
            workerCallback({
              endpoint: "version-env",
              payload: { appId: app.id, versionId, installId },
            }),
          );

        const loaded = yield* decodeExactly(
          ReintersectAppRuntimeEnvSchema,
          yield* envFor(published.id, install.id),
        );

        expect(loaded).toEqual({
          env: {
            REINTERSECT_BASE_URL: backendUrl,
            REINTERSECT_HOSTED: "1",
            REINTERSECT_APP_CLIENT_ID: "rac_launchpad",
            REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET,
          },
        });
        expect((yield* envFor(published.id, null)).status).toBe(200);
        expect((yield* envFor(superseded.id, null)).status).toBe(404);
        expect((yield* envFor(superseded.id, install.id)).status).toBe(404);
        expect((yield* envFor(preview.id, install.id)).status).toBe(404);
      }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.scopedLive("hands an inbound route the bundle of a published version that opens sockets", () =>
    Effect.gen(function* () {
      const client = yield* callbackClient;
      const app = yield* seedHostedApp();
      const egressHosts = ["api.vercel.com", "postgres://db.example.com:5432"];
      const published = yield* seedHostedVersion({
        appId: app.id,
        number: 1,
        status: "Published",
        egressHosts,
      });

      const target = yield* decodeExactly(
        ReintersectAppInboundTargetSchema,
        yield* client.send(
          workerCallback({ endpoint: "inbound-target", payload: { appId: app.id } }),
        ),
      );

      expect(target).toMatchObject({
        appId: app.id,
        versionId: published.id,
        egressHosts,
        bundle: { bundleSha: BUNDLE_SHA, compatibilityDate: "2026-10-01" },
      });
      expect(target.bundle?.envDigest).toMatch(/^[A-Za-z0-9_-]+$/);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.scopedLive("stores bounded log batches from the tail consumer", () =>
    Effect.gen(function* () {
      const client = yield* callbackClient;

      const accepted = yield* client.send(
        workerCallback({ endpoint: "logs", payload: { entries: [tailEntry("app1")] } }),
      );
      const oversized = yield* client.send(
        workerCallback({
          endpoint: "logs",
          payload: { entries: Array.makeBy(101, () => tailEntry("app1")) },
        }),
      );
      const misattributed = yield* client.send(
        workerCallback({
          endpoint: "logs",
          payload: { entries: [{ ...tailEntry("app1"), scriptName: "app_app2_v1" }] },
        }),
      );

      expect(accepted.status).toBe(204);
      expect(client.stored).toEqual([tailEntry("app1")]);
      expect(oversized.status).toBe(400);
      expect(misattributed.status).toBe(400);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});
