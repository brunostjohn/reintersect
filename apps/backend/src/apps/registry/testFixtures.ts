import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AppDomainResolver, AppRuntimeLogs } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Schema } from "effect";
import { githubRepositoriesTestLayer } from "#apps/deploy/testFixtures";
import { McpConnectTestLayer } from "#mcpConnectors/testFixtures";
import { CurrentOrgAndMember } from "#middleware/org/definition";

interface TestMember {
  readonly memberId: string;
  readonly userId: string;
  readonly role: string;
}

export const OWNER = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, role: "owner" };
export const ADMIN = { memberId: AUSTIN_MEMBER_ID, userId: AUSTIN_USER_ID, role: "admin" };
export const MEMBER = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, role: "member" };

export const VERIFIED_TXT = new Map<string, ReadonlyArray<string>>();

export const RegistryTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AppSecretsEncryptionTestLayer,
  BackgroundJobsTestLayer,
  McpConnectTestLayer,
  Layer.succeed(
    AppDomainResolver,
    AppDomainResolver.make({
      resolveTxt: (hostname) => Effect.succeed([...(VERIFIED_TXT.get(hostname) ?? [])]),
    }),
  ),
);

export const RegistryRpcServicesTestLayer = Layer.mergeAll(
  S3TestLayer,
  Layer.succeed(
    AppRuntimeLogs,
    AppRuntimeLogs.make({ append: () => Effect.void, read: () => Effect.succeed([]) }),
  ),
  githubRepositoriesTestLayer(),
);

export const actingAs = ({ memberId, userId, role }: TestMember) =>
  Layer.succeed(CurrentOrgAndMember, {
    member: { id: memberId, userId, organizationId: REINTERSECT_ORG_ID, role },
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    user: { id: userId, email: `${memberId}@reintersect.test` },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
  } as never);

export const testManifest = (overrides: Partial<ReintersectAppManifestEncoded> = {}) =>
  Schema.decodeUnknownSync(ReintersectAppManifestSchema)({
    schemaVersion: 1,
    name: "Acme Deploys",
    slug: "acme-deploys",
    hosting: "self",
    endpoint: { url: "https://acme.example.com/reintersect" },
    scopes: ["replies:write"],
    egressHosts: [],
    domains: [],
    env: [],
    blocks: [],
    references: [],
    messageActions: [],
    events: [],
    ...overrides,
  });

interface SeedRegistryAppOptions {
  readonly slug?: string;
  readonly ownerMemberId?: string;
  readonly hosting?: "SelfHosted" | "Hosted";
}

export const seedRegistryApp = Effect.fn("test.seedRegistryApp")(function* (
  options: SeedRegistryAppOptions = {},
) {
  const db = yield* PrismaService;

  const slug = options.slug ?? "acme-deploys";

  return yield* db.app.create({
    data: {
      slug,
      name: "Acme Deploys",
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: options.ownerMemberId ?? BRUNO_MEMBER_ID,
      hosting: options.hosting ?? "SelfHosted",
      clientId: `rac_${slug}`,
      secret: { create: { clientSecretHash: "0".repeat(64), signingKeyEnvelope: "{}" } },
    },
    select: { id: true, slug: true, organizationId: true, hosting: true, ownerMemberId: true },
  });
});

interface SeedRegistryInstallOptions {
  readonly appId: string;
  readonly versionId: string;
  readonly kind: "Workspace" | "DevMember";
  readonly scopes: ReadonlyArray<string>;
  readonly memberId?: string;
}

export const seedRegistryInstall = Effect.fn("test.seedRegistryInstall")(function* ({
  appId,
  versionId,
  kind,
  scopes,
  memberId = BRUNO_MEMBER_ID,
}: SeedRegistryInstallOptions) {
  const db = yield* PrismaService;

  return yield* db.appInstall.create({
    data: {
      appId,
      versionId,
      kind,
      organizationId: REINTERSECT_ORG_ID,
      memberId: kind === "DevMember" ? memberId : null,
      installedByMemberId: BRUNO_MEMBER_ID,
      scopes: [...scopes],
    },
    select: { id: true },
  });
});
