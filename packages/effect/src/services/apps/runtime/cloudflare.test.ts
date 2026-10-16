import type { HttpBody } from "@effect/platform";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Effect, Exit, Layer, Redacted } from "effect";
import { CloudflareAppsClient } from "./cloudflare";
import {
  AppBundleNotFoundError,
  AppRuntimeCloudflareError,
  AppRuntimeConfigurationError,
} from "./errors";
import { BUNDLE, BUNDLE_SHA } from "./testFixtures";

const ACCOUNT_URL = "https://api.cloudflare.com/client/v4/accounts/account1";

const SCRIPT = {
  namespace: "apps-prod",
  script: "app_app1_v3",
  bundle: BUNDLE,
  compatibilityDate: "2026-10-01",
  bindings: [
    { name: "TEAM", value: Redacted.make("launch"), secret: false },
    { name: "REINTERSECT_APP_SIGNING_SECRET", value: Redacted.make("whsec_x"), secret: true },
  ],
  tags: ["app-app1", "ws-org1", "version-version1"],
  tailConsumer: "reintersect-app-gateway-production",
};

const CREDENTIALS = new Map([
  ["CLOUDFLARE_APPS_API_TOKEN", "cf-token"],
  ["CLOUDFLARE_ACCOUNT_ID", "account1"],
]);

const envelope = (success = true) =>
  new Response(JSON.stringify({ success, errors: [], messages: [], result: null }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const clientLayer = (
  sent: Array<HttpClientRequest.HttpClientRequest>,
  reply: (request: HttpClientRequest.HttpClientRequest, attempt: number) => Response,
  credentials = CREDENTIALS,
) =>
  CloudflareAppsClient.Default.pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) => {
          const attempt = sent.length;

          sent.push(request);

          return Effect.succeed(HttpClientResponse.fromWeb(request, reply(request, attempt)));
        }),
      ),
    ),
    Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(credentials))),
  );

describe("CloudflareAppsClient", () => {
  it.effect("uploads a module script with tail consumer, tags and text bindings", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const client = yield* CloudflareAppsClient;

      yield* client.putScript(SCRIPT);

      const request = yield* Array.head(sent);
      const form = (request.body as HttpBody.FormData).formData;
      const metadata = yield* Effect.promise(() => (form.get("metadata") as Blob).text());
      const module = form.get("app.mjs") as File;

      expect(request.method).toBe("PUT");
      expect(request.url).toBe(
        `${ACCOUNT_URL}/workers/dispatch/namespaces/apps-prod/scripts/app_app1_v3`,
      );
      expect(request.headers.authorization).toBe("Bearer cf-token");
      expect(JSON.parse(metadata)).toEqual({
        main_module: "app.mjs",
        compatibility_date: "2026-10-01",
        compatibility_flags: ["nodejs_compat"],
        bindings: [
          { type: "plain_text", name: "TEAM", text: "launch" },
          { type: "secret_text", name: "REINTERSECT_APP_SIGNING_SECRET", text: "whsec_x" },
        ],
        tags: ["app-app1", "ws-org1", "version-version1"],
        tail_consumers: [{ service: "reintersect-app-gateway-production" }],
      });
      expect(module.name).toBe("app.mjs");
      expect(module.type).toBe("application/javascript+module");
      expect(new Uint8Array(yield* Effect.promise(() => module.arrayBuffer()))).toEqual(BUNDLE);
    }).pipe(Effect.provide(clientLayer(sent, () => envelope())));
  });

  it.effect("deletes every script carrying a tag and reports an unsuccessful envelope", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const client = yield* CloudflareAppsClient;

      yield* client.deleteScripts({ namespace: "apps-prod", tag: "app-app1" });
      const rejected = yield* client
        .deleteScripts({ namespace: "apps-staging", tag: "app-app1" })
        .pipe(Effect.flip);

      expect(sent[0]?.method).toBe("DELETE");
      expect(sent[0]?.url).toBe(`${ACCOUNT_URL}/workers/dispatch/namespaces/apps-prod/scripts`);
      expect(sent[0]?.urlParams).toEqual([["tags", "app-app1:yes"]]);
      expect(rejected).toEqual(
        new AppRuntimeCloudflareError({
          operation: "deleteScripts",
          reason: "Rejected",
          status: null,
        }),
      );
    }).pipe(Effect.provide(clientLayer(sent, (_, attempt) => envelope(attempt === 0))));
  });

  it.live("retries a transient bundle read and maps a missing bundle", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const client = yield* CloudflareAppsClient;

      const bytes = yield* client.getBundle({ bucket: "app-bundles", sha: BUNDLE_SHA });
      const missing = yield* client
        .getBundle({ bucket: "app-bundles", sha: "missing" })
        .pipe(Effect.flip);

      expect(bytes).toEqual(BUNDLE);
      expect(sent.map(({ method, url }) => [method, url])).toEqual([
        ["GET", `${ACCOUNT_URL}/r2/buckets/app-bundles/objects/${BUNDLE_SHA}.mjs`],
        ["GET", `${ACCOUNT_URL}/r2/buckets/app-bundles/objects/${BUNDLE_SHA}.mjs`],
        ["GET", `${ACCOUNT_URL}/r2/buckets/app-bundles/objects/missing.mjs`],
      ]);
      expect(missing).toEqual(new AppBundleNotFoundError({ bundleSha: "missing" }));
    }).pipe(
      Effect.provide(
        clientLayer(sent, (_, attempt) =>
          attempt === 0
            ? new Response("busy", { status: 503 })
            : new Response(attempt === 1 ? BUNDLE : "missing", {
                status: attempt === 1 ? 200 : 404,
              }),
        ),
      ),
    );
  });

  it.effect("uploads bundles once without retrying and needs both credentials", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const client = yield* CloudflareAppsClient;

      const exit = yield* client
        .putBundle({ bucket: "app-bundles", sha: BUNDLE_SHA, bytes: BUNDLE })
        .pipe(Effect.exit);

      expect(sent.map(({ method, url }) => [method, url])).toEqual([
        ["PUT", `${ACCOUNT_URL}/r2/buckets/app-bundles/objects/${BUNDLE_SHA}.mjs`],
      ]);
      expect(exit).toEqual(
        Exit.fail(
          new AppRuntimeCloudflareError({
            operation: "putBundle",
            reason: "Unavailable",
            status: 503,
          }),
        ),
      );
    }).pipe(Effect.provide(clientLayer(sent, () => new Response("busy", { status: 503 }))));
  });

  it.effect("reports missing Cloudflare credentials by variable", () =>
    Effect.gen(function* () {
      const client = yield* CloudflareAppsClient;

      const failure = yield* client
        .deleteScripts({ namespace: "apps-prod", tag: "app-app1" })
        .pipe(Effect.flip);

      expect(failure).toEqual(
        new AppRuntimeConfigurationError({ variable: "CLOUDFLARE_ACCOUNT_ID" }),
      );
    }).pipe(
      Effect.provide(
        clientLayer([], () => envelope(), new Map([["CLOUDFLARE_APPS_API_TOKEN", "cf-token"]])),
      ),
    ),
  );
});
