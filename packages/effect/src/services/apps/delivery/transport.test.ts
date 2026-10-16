import type {
  AppDeliveryContext,
  AppDevRelayService,
  AppHostedRoute,
  AppHostedRoutesService,
} from "#services/apps/delivery/types";
import type { AppWebhookSecrets } from "#services/apps/signing/types";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_APP_DISPATCH_TARGET_VERSION } from "@reintersect/api/apps/runtime";
import { Deferred, Duration, Effect, Exit, Fiber, Layer, TestClock } from "effect";
import { APP_DELIVERY_RESPONSE_MAX_BYTES } from "#services/apps/delivery/constants";
import { loadAppDeliveryContext } from "#services/apps/delivery/context";
import {
  AppInstallConfigUnreadableError,
  appDeliveryFailureCode,
} from "#services/apps/delivery/errors";
import { sealInstallConfigSecrets } from "#services/apps/delivery/installConfigSecrets";
import { deliverAppLifecycle } from "#services/apps/delivery/lifecycle";
import { AppDevRelay, AppDevRelayOffline, AppHostedRoutes } from "#services/apps/delivery/seams";
import {
  APP_ID,
  type ContextRow,
  capturingClient,
  contextRow,
  ENDPOINT_URL,
  fakePrisma,
  INSTALL_ID,
  NOW_MS,
  publicResolver,
  type SentRequest,
  SIGNING_KEY_ENVELOPE,
  SigningTestLayer,
  transportLayer,
  WEBHOOK_SECRET,
} from "#services/apps/delivery/testFixtures";
import { AppDispatchSigner } from "#services/apps/signing/dispatchSigner";
import { AppWebhookSigner, previewWebhookSecrets } from "#services/apps/signing/webhookSigner";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";

const DELIVERY = {
  id: "delivery_1",
  type: "app.installed",
  payload: { scopes: ["blocks:write"], config: {}, version: 3 },
  createdAt: new Date(NOW_MS - 60_000),
};

const DISPATCH_URL = `https://dispatch.reintersect.app/i/${INSTALL_ID}/reintersect`;

interface Scenario {
  readonly delivery?: typeof DELIVERY;
  readonly install?: ContextRow;
  readonly signingKeyEnvelope?: string | null;
  readonly installSettings?: unknown;
  readonly reply?: (request: SentRequest) => Response | undefined;
  readonly addresses?: ReadonlyArray<string>;
  readonly seams?: Layer.Layer<AppDevRelay | AppHostedRoutes>;
  readonly requested?: Deferred.Deferred<void>;
}

const deliver = ({
  delivery = DELIVERY,
  install = contextRow(),
  signingKeyEnvelope = SIGNING_KEY_ENVELOPE,
  installSettings,
  reply = () => new Response(null, { status: 204 }),
  addresses,
  seams,
  requested,
}: Scenario = {}) => {
  const sent: Array<SentRequest> = [];
  const platform = Layer.merge(
    fakePrisma({ install, signingKeyEnvelope, installSettings, created: [] }),
    capturingClient(sent, (request) => {
      if (requested !== undefined) Deferred.unsafeDone(requested, Exit.void);

      return reply(request);
    }),
  );
  const layer = Layer.merge(
    transportLayer({ platform, resolver: publicResolver(addresses), seams }),
    platform,
  );

  return Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    const context = yield* loadAppDeliveryContext(INSTALL_ID);
    const response = yield* deliverAppLifecycle({ context, delivery }).pipe(Effect.either);

    return { response, sent };
  }).pipe(Effect.provide(layer));
};

const HostedRoutesTestLayer = Layer.merge(
  AppDevRelayOffline,
  Layer.succeed(AppHostedRoutes, {
    resolve: ({ app, install, version }) =>
      Effect.succeed({
        url: DISPATCH_URL,
        target: {
          v: REINTERSECT_APP_DISPATCH_TARGET_VERSION,
          kind: "published",
          appId: app.id,
          installId: install.id,
          versionId: version.id,
          script: `app_${app.id}_v${version.number}`,
          egressHosts: ["api.example.com"],
        },
      }),
  } satisfies AppHostedRoutesService),
);

const PREVIEW_URL = "https://dispatch.reintersect.app/p/version_delivery_1/reintersect";

const BUNDLE_SHA = "a".repeat(64);

const PREVIEW_BUNDLE = {
  status: "Preview" as const,
  bundleSha: BUNDLE_SHA,
  compatDate: "2026-10-01",
};

const hostedRoute = ({ app, install, version }: AppDeliveryContext): AppHostedRoute => {
  const identity = {
    v: REINTERSECT_APP_DISPATCH_TARGET_VERSION,
    appId: app.id,
    installId: install.id,
    versionId: version.id,
    egressHosts: [],
  };

  return version.status === "Preview"
    ? {
        url: PREVIEW_URL,
        target: {
          kind: "previewBundle",
          ...identity,
          previewId: version.id,
          bundleSha: BUNDLE_SHA,
          compatibilityDate: "2026-10-01",
          envDigest: "env-digest",
        },
      }
    : {
        url: DISPATCH_URL,
        target: { kind: "published", ...identity, script: `app_${app.id}_v${version.number}` },
      };
};

const routingSeams = (relay: AppDevRelayService) =>
  Layer.merge(
    Layer.succeed(AppDevRelay, relay),
    Layer.succeed(AppHostedRoutes, {
      resolve: (context) => Effect.succeed(hostedRoute(context)),
    } satisfies AppHostedRoutesService),
  );

const destinationOf = (install: ContextRow) => {
  const relayed: Array<string> = [];
  const seams = routingSeams({
    deliver: () =>
      Effect.sync(() => relayed.push("relay")).pipe(Effect.as({ status: 200, body: "" })),
  });

  return deliver({ install, seams }).pipe(
    Effect.map(({ sent }) => [...relayed, ...sent.map(({ url }) => url)]),
  );
};

const verifyWebhook = (request: SentRequest) =>
  Effect.flatMap(AppWebhookSigner, (signer) =>
    signer.verify({ secrets: [WEBHOOK_SECRET], headers: request.headers, body: request.body }),
  ).pipe(Effect.provide(AppWebhookSigner.Default));

describe("AppDeliveryTransport", () => {
  it.effect("signs a self-hosted delivery the app verifies with its signing secret", () =>
    Effect.gen(function* () {
      const { response, sent } = yield* deliver();

      const [request] = sent;
      const verified = yield* verifyWebhook(request);
      const envelope = JSON.parse(request.body);

      expect(response).toMatchObject({ _tag: "Right", right: { status: 204 } });
      expect(request.url).toBe(ENDPOINT_URL);
      expect(verified.webhookId).toBe(DELIVERY.id);
      expect(request.headers).toMatchObject({
        "reintersect-delivery": "lifecycle",
        "reintersect-install": INSTALL_ID,
        "content-type": "application/json",
      });
      expect(envelope).toMatchObject({
        id: DELIVERY.id,
        type: DELIVERY.type,
        timestamp: DELIVERY.createdAt.toISOString(),
        app: { id: APP_ID, slug: "deploy-bot", version: 3 },
        install: { id: INSTALL_ID, workspaceId: "org_delivery_1", kind: "workspace" },
        locale: "en",
        timeZone: "UTC",
        data: DELIVERY.payload,
      });
      expect(envelope.installToken.token).toMatch(/^reiapp_/);
      expect(envelope.actor).toBeUndefined();
    }),
  );

  it.effect("carries the install's stored config and omits a missing or malformed one", () =>
    Effect.gen(function* () {
      const settings = { team: "platform", channels: ["deploys"], alerts: { daily: true } };

      const configured = yield* deliver({ installSettings: settings });
      const unconfigured = yield* deliver();
      const malformed = yield* deliver({ installSettings: ["platform"] });

      const installOf = ({ sent }: { readonly sent: ReadonlyArray<SentRequest> }) =>
        JSON.parse(sent[0].body).install;

      expect(installOf(configured)).toEqual({
        id: INSTALL_ID,
        workspaceId: "org_delivery_1",
        kind: "workspace",
        config: settings,
      });
      expect(installOf(unconfigured)).not.toHaveProperty("config");
      expect(installOf(malformed)).not.toHaveProperty("config");
      expect(yield* verifyWebhook(configured.sent[0])).toMatchObject({ webhookId: DELIVERY.id });
    }),
  );

  it.effect("opens sealed install config values only inside the signed delivery", () =>
    Effect.gen(function* () {
      const config = { team: "platform", apiToken: "tok_sealed_secret" };

      const sealed = yield* sealInstallConfigSecrets({
        installId: INSTALL_ID,
        config,
        secretKeys: ["apiToken"],
      }).pipe(Effect.provide(SigningTestLayer));
      const delivered = yield* deliver({
        installSettings: sealed,
        delivery: { ...DELIVERY, payload: { ...DELIVERY.payload, config: sealed } },
      });
      const envelope = JSON.parse(delivered.sent[0].body);

      expect(JSON.stringify(sealed)).not.toContain(config.apiToken);
      expect(envelope.install.config).toStrictEqual(config);
      expect(envelope.data.config).toStrictEqual(config);
      expect(yield* verifyWebhook(delivered.sent[0])).toMatchObject({ webhookId: DELIVERY.id });
    }),
  );

  it.effect("fails with a typed error when a sealed install config value is unreadable", () =>
    Effect.gen(function* () {
      const { response, sent } = yield* deliver({
        installSettings: { team: "platform", apiToken: { $sealed: "not-an-envelope" } },
      });

      expect(response).toMatchObject({
        _tag: "Left",
        left: { _tag: "AppInstallConfigUnreadableError", installId: INSTALL_ID },
      });
      expect(
        appDeliveryFailureCode(new AppInstallConfigUnreadableError({ installId: INSTALL_ID })),
      ).toBe("install_config_unreadable");
      expect(sent).toEqual([]);
    }),
  );

  it.effect("refuses endpoints that resolve to private addresses without sending", () =>
    Effect.gen(function* () {
      const { response, sent } = yield* deliver({ addresses: ["10.0.0.7"] });

      expect(response).toMatchObject({
        _tag: "Left",
        left: { _tag: "AppEndpointBlockedError", appId: APP_ID },
      });
      expect(sent).toEqual([]);
    }),
  );

  it.effect(
    "connects a self-hosted delivery to the address it validated, never a rebound one",
    () => {
      const lookups: Array<string> = [];
      const connections: Array<{
        readonly url: string;
        readonly addresses: ReadonlyArray<string>;
      }> = [];
      const rebinding = Layer.succeed(
        LinkDnsResolver,
        LinkDnsResolver.make({
          lookup: (hostname) => {
            lookups.push(hostname);

            return Effect.succeed(lookups.length === 1 ? ["93.184.216.34"] : ["10.0.0.7"]);
          },
        }),
      );
      const pins = Layer.succeed(
        PinnedFetch,
        PinnedFetch.make({
          to: (addresses) =>
            Object.assign(
              (input: string | URL | Request) => {
                connections.push({ url: String(input), addresses });

                return Promise.resolve(new Response(null, { status: 204 }));
              },
              { preconnect: () => undefined },
            ),
        }),
      );
      const platform = Layer.merge(
        fakePrisma({
          install: contextRow(),
          signingKeyEnvelope: SIGNING_KEY_ENVELOPE,
          created: [],
        }),
        FetchHttpClient.layer,
      );

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const context = yield* loadAppDeliveryContext(INSTALL_ID);
        const first = yield* deliverAppLifecycle({ context, delivery: DELIVERY }).pipe(
          Effect.either,
        );
        const rebound = yield* deliverAppLifecycle({ context, delivery: DELIVERY }).pipe(
          Effect.either,
        );

        expect(first).toMatchObject({ _tag: "Right", right: { status: 204 } });
        expect(rebound).toMatchObject({ _tag: "Left", left: { _tag: "AppEndpointBlockedError" } });
        expect(lookups).toEqual(["hooks.example.com", "hooks.example.com"]);
        expect(connections).toEqual([{ url: ENDPOINT_URL, addresses: ["93.184.216.34"] }]);
      }).pipe(
        Effect.provide(
          Layer.merge(transportLayer({ platform, resolver: rebinding, pins }), platform),
        ),
      );
    },
  );

  it.effect("refuses plain http endpoints and reports a missing endpoint", () =>
    Effect.gen(function* () {
      const insecure = yield* deliver({
        install: contextRow({ app: { endpointUrl: "http://hooks.example.com/reintersect" } }),
      });
      const missing = yield* deliver({ install: contextRow({ app: { endpointUrl: null } }) });

      expect(insecure.response).toMatchObject({ left: { _tag: "AppEndpointBlockedError" } });
      expect(missing.response).toMatchObject({ left: { _tag: "AppEndpointMissingError" } });
      expect([...insecure.sent, ...missing.sent]).toEqual([]);
    }),
  );

  it.effect("signs hosted deliveries for the dispatcher with the published target", () =>
    Effect.gen(function* () {
      const { response, sent } = yield* deliver({
        install: contextRow({ app: { hosting: "Hosted", endpointUrl: null } }),
        seams: HostedRoutesTestLayer,
      });

      const [request] = sent;
      const dispatch = yield* Effect.flatMap(AppDispatchSigner, (signer) =>
        signer.verifyDispatch({
          method: "POST",
          path: `/i/${INSTALL_ID}/reintersect`,
          headers: request.headers,
        }),
      ).pipe(Effect.provide(SigningTestLayer));
      const verified = yield* verifyWebhook(request);

      expect(response).toMatchObject({ _tag: "Right" });
      expect(request.url).toBe(DISPATCH_URL);
      expect(verified.webhookId).toBe(DELIVERY.id);
      expect(dispatch.webhookId).toBe(DELIVERY.id);
      expect(JSON.parse(Buffer.from(dispatch.target, "base64url").toString("utf8"))).toEqual({
        v: 1,
        kind: "published",
        appId: APP_ID,
        installId: INSTALL_ID,
        versionId: "version_delivery_1",
        script: `app_${APP_ID}_v3`,
        egressHosts: ["api.example.com"],
      });
    }),
  );

  it.effect("fails hosted deliveries as unavailable until the runtime seam is provided", () =>
    Effect.gen(function* () {
      const { response } = yield* deliver({
        install: contextRow({ app: { hosting: "Hosted", endpointUrl: null } }),
      });

      expect(response).toMatchObject({
        left: { _tag: "AppHostedRuntimeUnavailableError", appId: APP_ID },
      });
    }),
  );

  it.effect("routes dev installs to the relay and reports an offline dev server", () =>
    Effect.gen(function* () {
      const relayed: Array<SentRequest> = [];
      const relay = Layer.merge(
        Layer.succeed(AppDevRelay, {
          deliver: ({ headers, body }) =>
            Effect.sync(() => relayed.push({ url: "relay", headers, body })).pipe(
              Effect.as({ status: 200, body: "" }),
            ),
        }),
        Layer.succeed(AppHostedRoutes, { resolve: () => Effect.never }),
      );
      const devInstall = contextRow({ install: { kind: "DevMember" } });

      const offline = yield* deliver({ install: devInstall });
      const online = yield* deliver({ install: devInstall, seams: relay });
      const verified = yield* verifyWebhook(relayed[0]);

      expect(offline.response).toMatchObject({
        left: { _tag: "AppDevServerOfflineError", installId: INSTALL_ID },
      });
      expect(online.response).toMatchObject({ right: { status: 200 } });
      expect([...offline.sent, ...online.sent]).toEqual([]);
      expect(verified.webhookId).toBe(DELIVERY.id);
      expect(JSON.parse(relayed[0].body).install.kind).toBe("dev");
    }),
  );

  it.effect("routes hosted preview bundles through the dispatcher and local dev to the relay", () =>
    Effect.gen(function* () {
      const hosted = { hosting: "Hosted" as const, endpointUrl: null };
      const dev = { kind: "DevMember" as const };

      const destinations = yield* Effect.all({
        devPreview: destinationOf(
          contextRow({ app: hosted, install: dev, version: PREVIEW_BUNDLE }),
        ),
        workspacePreview: destinationOf(contextRow({ app: hosted, version: PREVIEW_BUNDLE })),
        devPublished: destinationOf(
          contextRow({
            app: hosted,
            install: dev,
            version: { bundleSha: BUNDLE_SHA, compatDate: "2026-10-01" },
          }),
        ),
        devLocalPreview: destinationOf(
          contextRow({ app: hosted, install: dev, version: { status: "Preview" } }),
        ),
        selfHostedDev: destinationOf(contextRow({ install: dev })),
      });

      expect(destinations).toEqual({
        devPreview: [PREVIEW_URL],
        workspacePreview: [PREVIEW_URL],
        devPublished: [DISPATCH_URL],
        devLocalPreview: ["relay"],
        selfHostedDev: ["relay"],
      });
    }),
  );

  it.effect("signs a dev preview delivery for the dispatcher's preview path", () =>
    Effect.gen(function* () {
      const { response, sent } = yield* deliver({
        install: contextRow({
          app: { hosting: "Hosted", endpointUrl: null },
          install: { kind: "DevMember" },
          version: PREVIEW_BUNDLE,
        }),
        seams: routingSeams({ deliver: () => Effect.never }),
      });

      const [request] = sent;
      const dispatch = yield* Effect.flatMap(AppDispatchSigner, (signer) =>
        signer.verifyDispatch({
          method: "POST",
          path: "/p/version_delivery_1/reintersect",
          headers: request.headers,
        }),
      ).pipe(Effect.provide(SigningTestLayer));

      expect(response).toMatchObject({ _tag: "Right" });
      expect(JSON.parse(Buffer.from(dispatch.target, "base64url").toString("utf8"))).toMatchObject({
        kind: "previewBundle",
        previewId: "version_delivery_1",
        installId: INSTALL_ID,
      });
      expect(JSON.parse(request.body).install.kind).toBe("dev");
    }),
  );

  it.effect("signs hosted preview deliveries with the preview secret, never the app's own", () =>
    Effect.gen(function* () {
      const hosted = { hosting: "Hosted" as const, endpointUrl: null };
      const seams = routingSeams({ deliver: () => Effect.never });

      const preview = yield* deliver({
        install: contextRow({
          app: hosted,
          install: { kind: "DevMember" },
          version: PREVIEW_BUNDLE,
        }),
        seams,
      });
      const published = yield* deliver({
        install: contextRow({
          app: hosted,
          version: { bundleSha: BUNDLE_SHA, compatDate: "2026-10-01" },
        }),
        seams,
      });
      const previewSecrets = yield* previewWebhookSecrets([WEBHOOK_SECRET]);
      const verifies = (secrets: AppWebhookSecrets, request: SentRequest) =>
        Effect.flatMap(AppWebhookSigner, (signer) =>
          signer.verify({ secrets, headers: request.headers, body: request.body }),
        ).pipe(Effect.provide(AppWebhookSigner.Default), Effect.exit, Effect.map(Exit.isSuccess));

      expect(yield* verifies(previewSecrets, preview.sent[0])).toBe(true);
      expect(yield* verifies([WEBHOOK_SECRET], preview.sent[0])).toBe(false);
      expect(yield* verifies([WEBHOOK_SECRET], published.sent[0])).toBe(true);
      expect(yield* verifies(previewSecrets, published.sent[0])).toBe(false);
    }),
  );

  it.effect("times out a lifecycle delivery the endpoint never answers", () =>
    Effect.gen(function* () {
      const requested = yield* Deferred.make<void>();
      const fiber = yield* deliver({ reply: () => undefined, requested }).pipe(Effect.fork);

      yield* Deferred.await(requested);
      yield* TestClock.adjust(Duration.seconds(16));

      const { response } = yield* Fiber.join(fiber);

      expect(response).toMatchObject({
        left: { _tag: "AppDeliveryTimeoutError", deliveryClass: "lifecycle" },
      });
    }),
  );

  it.effect("rejects oversized responses and missing signing keys", () =>
    Effect.gen(function* () {
      const oversized = yield* deliver({
        reply: () => new Response("x".repeat(APP_DELIVERY_RESPONSE_MAX_BYTES + 1)),
      });
      const unsigned = yield* deliver({ signingKeyEnvelope: null });

      expect(oversized.response).toMatchObject({
        left: { _tag: "AppDeliveryResponseInvalidError", reason: "TooLarge" },
      });
      expect(unsigned.response).toMatchObject({
        left: { _tag: "AppSigningKeyUnavailableError", reason: "Missing" },
      });
      expect(unsigned.sent).toEqual([]);
    }),
  );
});
