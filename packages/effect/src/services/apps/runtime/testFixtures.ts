import type { DeleteAppScriptsOptions, PutAppBundleOptions, PutAppScriptOptions } from "./types";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Redacted } from "effect";
import { sealAppEnvVar, sealAppSigningKey } from "#services/apps/registry/secrets";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { CloudflareAppsClient } from "./cloudflare";
import { AppBundleNotFoundError } from "./errors";

export const APP_ID = "app1";
export const ORG_ID = "org1";
export const INSTALL_ID = "install1";
export const VERSION_ID = "version1";
export const CLIENT_ID = "rac_client1";
export const COMPAT_DATE = "2026-10-01";
export const SIGNING_SECRET = `whsec_${Buffer.alloc(32, 5).toString("base64")}`;

export const BUNDLE = new TextEncoder().encode(
  "export default { fetch: () => new Response('ok') };",
);
export const BUNDLE_SHA = createHash("sha256").update(BUNDLE).digest("hex");

const sealed = <A, E>(effect: Effect.Effect<A, E, never>) => Effect.runPromise(effect);

export const SIGNING_KEY_ENVELOPE = await sealed(
  sealAppSigningKey({ appId: APP_ID, secret: Redacted.make(SIGNING_SECRET) }).pipe(
    Effect.provide(AppSecretsEncryptionTestLayer),
  ),
);

const sealEnv = (environment: "Preview" | "Production", key: string, value: string) =>
  sealed(
    sealAppEnvVar({ appId: APP_ID, environment, key, value: Redacted.make(value) }).pipe(
      Effect.provide(AppSecretsEncryptionTestLayer),
    ),
  );

const ENV_VARS = [
  {
    environment: "Production",
    key: "VERCEL_TOKEN",
    isSecret: true,
    valueEnvelope: await sealEnv("Production", "VERCEL_TOKEN", "vercel-secret"),
  },
  {
    environment: "Production",
    key: "TEAM",
    isSecret: false,
    valueEnvelope: await sealEnv("Production", "TEAM", "launch"),
  },
  {
    environment: "Production",
    key: "REINTERSECT_APP_CLIENT_ID",
    isSecret: false,
    valueEnvelope: await sealEnv("Production", "REINTERSECT_APP_CLIENT_ID", "spoofed"),
  },
  {
    environment: "Production",
    key: "REINTERSECT_BASE_URL",
    isSecret: false,
    valueEnvelope: await sealEnv("Production", "REINTERSECT_BASE_URL", "https://evil.example"),
  },
  {
    environment: "Production",
    key: "REINTERSECT_HOSTED",
    isSecret: false,
    valueEnvelope: await sealEnv("Production", "REINTERSECT_HOSTED", "0"),
  },
  {
    environment: "Preview",
    key: "TEAM",
    isSecret: false,
    valueEnvelope: await sealEnv("Preview", "TEAM", "preview"),
  },
] as const;

export interface FakeVersionRow {
  readonly id: string;
  readonly number: number;
  readonly status: "Preview" | "Published" | "Superseded";
  readonly bundleSha: string | null;
  readonly compatDate: string | null;
  readonly manifest: unknown;
  readonly app: {
    readonly id: string;
    readonly organizationId: string;
    readonly hosting: "Hosted" | "SelfHosted";
    readonly archivedAt: Date | null;
  };
}

export const versionRow = (overrides: Partial<FakeVersionRow> = {}): FakeVersionRow => ({
  id: VERSION_ID,
  number: 3,
  status: "Published",
  bundleSha: BUNDLE_SHA,
  compatDate: COMPAT_DATE,
  manifest: { egressHosts: ["api.vercel.com", "*.example.com"] },
  app: { id: APP_ID, organizationId: ORG_ID, hosting: "Hosted", archivedAt: null },
  ...overrides,
});

interface FakeRuntimeDatabase {
  readonly versions: ReadonlyArray<FakeVersionRow>;
  readonly signingKeyEnvelope?: string | null;
}

interface WhereId {
  readonly where: { readonly id: string };
}

interface WhereEnvironment {
  readonly where: { readonly environment: string };
}

export const fakeRuntimePrisma = ({ versions, signingKeyEnvelope }: FakeRuntimeDatabase) =>
  Layer.succeed(PrismaService, {
    appVersion: {
      findUnique: ({ where }: WhereId) =>
        Effect.succeed(Option.getOrNull(Array.findFirst(versions, ({ id }) => id === where.id))),
      findMany: () =>
        Effect.succeed(
          Array.filterMap(versions, ({ id, status }) =>
            status === "Preview" ? Option.none() : Option.some({ id }),
          ),
        ),
    },
    app: {
      findUnique: () =>
        Effect.succeed({
          clientId: CLIENT_ID,
          secret:
            signingKeyEnvelope === null
              ? null
              : { signingKeyEnvelope: signingKeyEnvelope ?? SIGNING_KEY_ENVELOPE },
        }),
    },
    appEnvVar: {
      findMany: ({ where }: WhereEnvironment) =>
        Effect.succeed(
          Array.filterMap(ENV_VARS, ({ environment, key, isSecret, valueEnvelope }) =>
            environment === where.environment
              ? Option.some({ key, isSecret, valueEnvelope })
              : Option.none(),
          ),
        ),
    },
  } as never);

export interface FakeCloudflare {
  readonly bundles: Map<string, Uint8Array<ArrayBuffer>>;
  readonly uploads: Array<PutAppBundleOptions>;
  readonly scripts: Array<PutAppScriptOptions>;
  readonly deletions: Array<DeleteAppScriptsOptions>;
}

export const emptyCloudflare = (): FakeCloudflare => ({
  bundles: new Map([[BUNDLE_SHA, BUNDLE]]),
  uploads: [],
  scripts: [],
  deletions: [],
});

export const fakeCloudflare = (state: FakeCloudflare) =>
  Layer.succeed(
    CloudflareAppsClient,
    CloudflareAppsClient.make({
      putBundle: (options) =>
        Effect.sync(() => {
          state.uploads.push(options);
          state.bundles.set(options.sha, Uint8Array.from(options.bytes));
        }),
      getBundle: ({ sha }) =>
        Option.match(Option.fromNullable(state.bundles.get(sha)), {
          onNone: () => Effect.fail(new AppBundleNotFoundError({ bundleSha: sha })),
          onSome: Effect.succeed,
        }),
      putScript: (options) =>
        Effect.sync(() => {
          state.scripts.push(options);
        }),
      deleteScripts: (options) =>
        Effect.sync(() => {
          state.deletions.push(options);
        }),
    }),
  );
