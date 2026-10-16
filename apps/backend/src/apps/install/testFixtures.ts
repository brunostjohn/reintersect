import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import type { AppDistribution, AppVersionStatus } from "@reintersect/database/generatedClient";
import { RateLimiter } from "@effect/experimental";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  AppTokenIssuer,
  appAccessDigest,
  appAccessGrants,
  hashAppClientSecret,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Redacted, Schema } from "effect";
import { testManifest } from "#apps/registry/testFixtures";
import { McpConnectTestLayer } from "#mcpConnectors/testFixtures";

interface SeedInstallableAppOptions {
  readonly slug?: string;
  readonly organizationId?: string;
  readonly ownerMemberId?: string;
  readonly distribution?: AppDistribution;
  readonly status?: AppVersionStatus;
  readonly manifest?: Partial<ReintersectAppManifestEncoded>;
}

interface SeedAppVersionOptions {
  readonly appId: string;
  readonly number: number;
  readonly status: AppVersionStatus;
  readonly manifest: Partial<ReintersectAppManifestEncoded>;
  readonly createdByMemberId?: string | null;
}

export const CLIENT_SECRET = Redacted.make("racs_acme-test-client-secret");
export const REDIRECT_URI = "https://acme.example.com/reintersect/callback";
export const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
export const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const generateJwtKey = async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);

  return JSON.stringify({
    kty: "EC",
    crv: "P-256",
    alg: "ES256",
    use: "sig",
    kid: "install-test",
    x: jwk.x,
    y: jwk.y,
    d: jwk.d,
  });
};

const JWT_KEY = await generateJwtKey();

export const AppTokenIssuerTestLayer = AppTokenIssuer.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", JWT_KEY]])),
    ),
  ),
);

export const InstallTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AppTokenIssuerTestLayer,
  AppSecretsEncryptionTestLayer,
  BackgroundJobsTestLayer,
  McpConnectTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

export const seedAppVersion = Effect.fn("test.seedAppVersion")(function* ({
  appId,
  number,
  status,
  manifest,
  createdByMemberId = BRUNO_MEMBER_ID,
}: SeedAppVersionOptions) {
  const db = yield* PrismaService;

  const decoded = testManifest(manifest);
  const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(decoded);

  return yield* db.appVersion.create({
    data: {
      appId,
      number,
      status,
      manifest: encoded,
      manifestHash: `hash-${number}`,
      accessDigest: appAccessDigest(appAccessGrants(decoded)),
      ...(createdByMemberId === null
        ? { createdVia: "GithubOidc" as const }
        : { createdVia: "Member" as const, createdByMemberId }),
    },
    select: { id: true, number: true },
  });
});

export const seedInstallableApp = Effect.fn("test.seedInstallableApp")(function* (
  options: SeedInstallableAppOptions = {},
) {
  const db = yield* PrismaService;

  const slug = options.slug ?? "acme-deploys";
  const app = yield* db.app.create({
    data: {
      slug,
      name: "Acme Deploys",
      organizationId: options.organizationId ?? REINTERSECT_ORG_ID,
      ownerMemberId: options.ownerMemberId ?? BRUNO_MEMBER_ID,
      distribution: options.distribution ?? "Private",
      clientId: `rac_${slug}`,
      redirectUris: [REDIRECT_URI],
      secret: {
        create: { clientSecretHash: hashAppClientSecret(CLIENT_SECRET), signingKeyEnvelope: "{}" },
      },
    },
    select: { id: true, clientId: true, name: true },
  });
  const version = yield* seedAppVersion({
    appId: app.id,
    number: 1,
    status: options.status ?? "Published",
    manifest: { slug, ...options.manifest },
  });

  return { app, version };
});

export const installLink = (clientId: string) => ({
  clientId,
  redirectUri: REDIRECT_URI,
  codeChallenge: CODE_CHALLENGE,
  codeChallengeMethod: "S256",
  kind: "workspace" as const,
});

export const codeFrom = (redirectUrl: string) =>
  new URL(redirectUrl).searchParams.get("code") ?? "";
