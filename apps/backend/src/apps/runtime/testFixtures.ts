import type { ReintersectAppRuntimeTailEntry } from "@reintersect/api/apps/runtime";
import type { DeleteAppScriptsOptions, PutAppScriptOptions } from "@reintersect/effect/services";
import { createHash } from "node:crypto";
import {
  REINTERSECT_APP_DISPATCH_ID_HEADER,
  REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER,
  REINTERSECT_APP_DISPATCH_TARGET_HEADER,
  REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER,
  REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX,
  reintersectAppDispatchCanonicalString,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import {
  AppBundleNotFoundError,
  AppRuntimeCloudflareError,
  AppRuntimeLogs,
  CloudflareAppsClient,
  sealAppEnvVar,
  sealAppSigningKey,
} from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, Encoding, Layer, Redacted } from "effect";
import { seedRegistryApp } from "#apps/registry/testFixtures";

const CALLBACK_KEY = Buffer.alloc(32, 8).toString("base64");

export const SIGNING_SECRET = `whsec_${Buffer.alloc(32, 5).toString("base64")}`;

export const BUNDLE = new TextEncoder().encode(
  "export default { fetch: () => new Response('ok') };",
);

export const BUNDLE_SHA = createHash("sha256").update(BUNDLE).digest("hex");

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;

const jwtKey = await crypto.subtle
  .generateKey(ES256, true, ["sign", "verify"])
  .then((pair) => crypto.subtle.exportKey("jwk", pair.privateKey))
  .then((jwk) =>
    JSON.stringify({
      kty: "EC",
      crv: "P-256",
      alg: "ES256",
      use: "sig",
      kid: "runtime-test",
      x: jwk.x,
      y: jwk.y,
      d: jwk.d,
    }),
  );

export const RUNTIME_KEYS = ConfigProvider.fromMap(
  new Map([
    ["APP_DISPATCH_HMAC_KEY", Buffer.alloc(32, 7).toString("base64")],
    ["APP_RUNTIME_CALLBACK_KEY", CALLBACK_KEY],
    ["REINTERSECT_APP_JWT_PRIVATE_KEY", jwtKey],
  ]),
);

const encoder = new TextEncoder();

interface WorkerCallbackOptions {
  readonly endpoint: string;
  readonly payload: unknown;
  readonly key?: string;
  readonly nowMs?: number;
  readonly sentBody?: string;
}

export const workerCallback = async ({
  endpoint,
  payload,
  key = CALLBACK_KEY,
  nowMs = Date.now(),
  sentBody,
}: WorkerCallbackOptions) => {
  const url = new URL(`${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/${endpoint}`, backendUrl);
  const body = JSON.stringify(payload);
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    Buffer.from(key, "base64"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(body));
  const webhookId = `msg_${crypto.randomUUID()}`;
  const timestamp = `${Math.floor(nowMs / 1000)}`;
  const target = `sha256=${Encoding.encodeBase64Url(new Uint8Array(digest))}`;
  const canonical = reintersectAppDispatchCanonicalString({
    method: "POST",
    path: `${url.pathname}${url.search}`,
    webhookId,
    timestamp,
    target,
  });
  const signature = await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(canonical));

  return new Request(url, {
    method: "POST",
    headers: {
      [REINTERSECT_APP_DISPATCH_ID_HEADER]: webhookId,
      [REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER]: timestamp,
      [REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER]: Encoding.encodeBase64(new Uint8Array(signature)),
      [REINTERSECT_APP_DISPATCH_TARGET_HEADER]: target,
      "content-type": "application/json",
    },
    body: sentBody ?? body,
  });
};

export const recordingLogs = (stored: Array<ReintersectAppRuntimeTailEntry>) =>
  Layer.succeed(
    AppRuntimeLogs,
    AppRuntimeLogs.make({
      append: (entries) => Effect.sync(() => void stored.push(...entries)),
      read: () => Effect.succeed([]),
    }),
  );

export const recordingCloudflare = (
  scripts: Array<PutAppScriptOptions>,
  deletions: Array<DeleteAppScriptsOptions> = [],
) =>
  Layer.succeed(
    CloudflareAppsClient,
    CloudflareAppsClient.make({
      putBundle: () => Effect.void,
      getBundle: ({ sha }) =>
        sha === BUNDLE_SHA
          ? Effect.succeed(BUNDLE)
          : Effect.fail(new AppBundleNotFoundError({ bundleSha: sha })),
      putScript: (options) => Effect.sync(() => void scripts.push(options)),
      deleteScripts: (options) => Effect.sync(() => void deletions.push(options)),
    }),
  );

const cloudflareDown = (operation: AppRuntimeCloudflareError["operation"]) =>
  Effect.fail(new AppRuntimeCloudflareError({ operation, reason: "Unavailable", status: 503 }));

export const UnavailableCloudflareLayer = Layer.succeed(
  CloudflareAppsClient,
  CloudflareAppsClient.make({
    putBundle: () => cloudflareDown("putBundle"),
    getBundle: () => cloudflareDown("getBundle"),
    putScript: () => cloudflareDown("putScript"),
    deleteScripts: () => cloudflareDown("deleteScripts"),
  }),
);

interface SeedHostedVersionOptions {
  readonly appId: string;
  readonly number: number;
  readonly status: "Preview" | "Published" | "Superseded";
  readonly egressHosts?: ReadonlyArray<string>;
  readonly icon?: string;
}

export const seedHostedApp = Effect.fn("test.seedHostedApp")(function* (slug = "launchpad") {
  const db = yield* PrismaService;

  const app = yield* seedRegistryApp({ slug, hosting: "Hosted" });
  const signingKeyEnvelope = yield* sealAppSigningKey({
    appId: app.id,
    secret: Redacted.make(SIGNING_SECRET),
  });
  const previewTeam = yield* sealAppEnvVar({
    appId: app.id,
    environment: "Preview",
    key: "TEAM",
    value: Redacted.make("preview"),
  });

  yield* db.appSecret.update({ where: { appId: app.id }, data: { signingKeyEnvelope } });
  yield* db.appEnvVar.create({
    data: { appId: app.id, environment: "Preview", key: "TEAM", valueEnvelope: previewTeam },
  });

  return app;
});

export const seedHostedVersion = Effect.fn("test.seedHostedVersion")(function* ({
  appId,
  number,
  status,
  egressHosts = ["api.vercel.com"],
  icon,
}: SeedHostedVersionOptions) {
  const db = yield* PrismaService;

  return yield* db.appVersion.create({
    data: {
      appId,
      number,
      status,
      manifest: {
        schemaVersion: 1,
        name: "Launchpad",
        slug: "launchpad",
        hosting: "reintersect",
        scopes: ["replies:write"],
        egressHosts: [...egressHosts],
        domains: [],
        env: [],
        blocks: [],
        references: [],
        messageActions: [],
        events: [],
        ...(icon === undefined ? {} : { icon }),
      },
      manifestHash: `hash-${number}`,
      accessDigest: `digest-${number}`,
      bundleSha: BUNDLE_SHA,
      compatDate: "2026-10-01",
      createdVia: "Member",
    },
    select: { id: true, number: true },
  });
});
