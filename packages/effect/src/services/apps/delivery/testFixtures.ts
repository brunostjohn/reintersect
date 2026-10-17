import type { HttpBody } from "@effect/platform";
import type { AppDeliveryContext } from "./types";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { sealAppSigningKey } from "#services/apps/registry/secrets";
import { AppDispatchSigner } from "#services/apps/signing/dispatchSigner";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { AppWebhookSigner } from "#services/apps/signing/webhookSigner";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import {
  APP_SECRETS_TEST_KEY,
  AppSecretsEncryptionTestLayer,
} from "#testFixtures/appSecretsEncryption";
import { AppInteractiveDeliveries } from "./interactive";
import {
  type AppDevRelay,
  AppDevRelayOffline,
  type AppHostedRoutes,
  AppHostedRoutesUnavailable,
} from "./seams";
import { AppDeliveryTransport } from "./transport";

export const NOW_MS = Date.parse("2026-10-04T12:00:00.000Z");

export const APP_ID = "app_delivery_1";

export const INSTALL_ID = "install_delivery_1";

export const ENDPOINT_URL = "https://hooks.example.com/reintersect";

const DISPATCH_KEY = Buffer.alloc(32, 7).toString("base64");

export const WEBHOOK_SECRET = Redacted.make(`whsec_${Buffer.alloc(32, 5).toString("base64")}`);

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
      kid: "delivery-test",
      x: jwk.x,
      y: jwk.y,
      d: jwk.d,
    }),
  );

export const SIGNING_KEY_ENVELOPE = await sealAppSigningKey({
  appId: APP_ID,
  secret: WEBHOOK_SECRET,
}).pipe(Effect.provide(AppSecretsEncryptionTestLayer), Effect.runPromise);

const TEST_CONFIG = ConfigProvider.fromMap(
  new Map([
    ["APP_DISPATCH_HMAC_KEY", DISPATCH_KEY],
    ["APP_RUNTIME_CALLBACK_KEY", Buffer.alloc(32, 8).toString("base64")],
    ["REINTERSECT_APP_JWT_PRIVATE_KEY", jwtKey],
    ["APP_SECRETS_ENCRYPTION_KEY", APP_SECRETS_TEST_KEY],
  ]),
);

interface ContextRowOverrides {
  readonly install?: Partial<Omit<AppDeliveryContext["install"], "id">>;
  readonly app?: Partial<Omit<AppDeliveryContext["app"], "id">>;
  readonly version?: Partial<Omit<AppDeliveryContext["version"], "id">>;
}

export const contextRow = ({ install, app, version }: ContextRowOverrides = {}) => ({
  id: INSTALL_ID,
  organizationId: "org_delivery_1",
  kind: "Workspace" as AppDeliveryContext["install"]["kind"],
  status: "Active" as AppDeliveryContext["install"]["status"],
  scopes: ["blocks:write"],
  deliveryDisabledAt: null,
  devSessionConnectedAt: null,
  ...install,
  app: {
    id: APP_ID,
    slug: "deploy-bot",
    hosting: "SelfHosted" as AppDeliveryContext["app"]["hosting"],
    endpointUrl: ENDPOINT_URL as string | null,
    archivedAt: null,
    ownerMemberId: null,
    ...app,
  },
  version: {
    id: "version_delivery_1",
    number: 3,
    status: "Published" as AppDeliveryContext["version"]["status"],
    bundleSha: null as string | null,
    compatDate: null as string | null,
    ...version,
  },
});

export type ContextRow = ReturnType<typeof contextRow>;

export interface FakeDatabase {
  readonly install: ContextRow | null;
  readonly signingKeyEnvelope: string | null;
  readonly installSettings?: unknown;
  readonly member?: unknown;
  readonly created: Array<unknown>;
}

export const fakePrisma = (database: FakeDatabase) =>
  Layer.succeed(PrismaService, {
    appInstall: { findUnique: () => Effect.succeed(database.install) },
    appInstallConfig: {
      findUnique: () =>
        Effect.succeed(
          database.installSettings === undefined ? null : { settings: database.installSettings },
        ),
    },
    appSecret: {
      findUnique: () =>
        Effect.succeed(
          database.signingKeyEnvelope === null
            ? null
            : {
                signingKeyEnvelope: database.signingKeyEnvelope,
                previousSigningKeyEnvelope: null,
                previousSigningKeyExpiresAt: null,
              },
        ),
    },
    member: { findUnique: () => Effect.succeed(database.member ?? null) },
    appDelivery: {
      create: ({ data }: { readonly data: { readonly id: string } }) =>
        Effect.sync(() => {
          database.created.push(data);

          return { id: data.id };
        }),
    },
  } as never);

export interface SentRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export const capturingClient = (
  sent: Array<SentRequest>,
  reply: (request: SentRequest) => Response | undefined,
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      const captured = {
        url: request.url,
        headers: request.headers,
        body: new TextDecoder().decode((request.body as HttpBody.Uint8Array).body),
      };
      const response = reply(captured);

      sent.push(captured);

      return response === undefined
        ? Effect.never
        : Effect.succeed(HttpClientResponse.fromWeb(request, response));
    }),
  );

export const publicResolver = (addresses: ReadonlyArray<string> = ["93.184.216.34"]) =>
  Layer.succeed(
    LinkDnsResolver,
    LinkDnsResolver.make({ lookup: () => Effect.succeed([...addresses]) }),
  );

export const SigningTestLayer = Layer.mergeAll(
  AppWebhookSigner.Default,
  AppDispatchSigner.Default,
  AppTokenIssuer.Default,
  AppSecretsEncryption.Default,
).pipe(Layer.provide(Layer.setConfigProvider(TEST_CONFIG)));

interface TransportLayerOptions<E> {
  readonly platform: Layer.Layer<PrismaService | HttpClient.HttpClient, E>;
  readonly resolver?: Layer.Layer<LinkDnsResolver>;
  readonly pins?: Layer.Layer<PinnedFetch>;
  readonly seams?: Layer.Layer<AppDevRelay | AppHostedRoutes>;
}

export const transportLayer = <E>({
  platform,
  resolver = publicResolver(),
  pins = PinnedFetch.Default,
  seams = Layer.merge(AppDevRelayOffline, AppHostedRoutesUnavailable),
}: TransportLayerOptions<E>) =>
  AppDeliveryTransport.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.mergeAll(SigningTestLayer, resolver, pins, seams, platform)),
  );

export const interactiveLayer = <E>(
  platform: Layer.Layer<PrismaService | HttpClient.HttpClient, E>,
) =>
  AppInteractiveDeliveries.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.merge(transportLayer({ platform }), platform)),
  );

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
