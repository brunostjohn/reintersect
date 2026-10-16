import type {
  BeginWorkspaceIntegrationOptions,
  ScheduleWebPageCrawlOptions,
} from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import {
  Headers,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  KeyValueStore,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
  parseGithubReferenceUrl,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  isSealedSecret,
  LinearIssues,
  RedisClientService,
  ReintersectReferences,
  sealIntegrationSecrets,
  WebPageCrawlScheduler,
  WebPages,
  WebReferences,
  WorkspaceIntegrations,
  writeCodingRepositories,
} from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  AppSecretsEncryptionTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import {
  Array,
  Cause,
  type Context,
  Deferred,
  Effect,
  Equal,
  Exit,
  Fiber,
  Layer,
  Option,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { CurrentOrgAndMember, OrgAndMember } from "#middleware/org/definition";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { IntegrationsRPCLive } from "#routes/integrations";
import { IntegrationsRPC } from "#rpc";

vi.mock("#services/index", async () => {
  const { Context: EffectContext } = await import("effect");
  return { BetterAuth: EffectContext.GenericTag("IntegrationsTestBetterAuth") };
});

const identityFor = (role: string) => ({
  org: { id: "org_1", name: "Reintersect" },
  member: {
    id: "member_1",
    role,
    userId: "user_1",
    organizationId: "org_1",
    createdAt: new Date(0),
  },
  session: { userId: "user_1", activeOrganizationId: "org_1" },
  user: { id: "user_1", email: "owner@example.com" },
});

const paidFor = (role: string) => new Paid({ paid: true, ...identityFor(role) });

const orgFor = (role: string) => new OrgAndMember(identityFor(role));

const GITHUB_INSTALLATION_REPOSITORIES = [
  {
    id: 11,
    name: "reintersect",
    full_name: "reintersect/reintersect",
    private: true,
    default_branch: "dev",
    clone_url: "https://github.com/reintersect/reintersect.git",
    owner: { login: "reintersect" },
  },
  {
    id: 22,
    name: "docs",
    full_name: "reintersect/docs",
    private: false,
    default_branch: "main",
    clone_url: "https://github.com/reintersect/docs.git",
    owner: { login: "reintersect" },
  },
];

const GITHUB_REPOSITORIES_BODY = {
  total_count: GITHUB_INSTALLATION_REPOSITORIES.length,
  repositories: GITHUB_INSTALLATION_REPOSITORIES,
};

const LINEAR_TEAMS = [
  { id: "linear-team-1", key: "PLT", name: "Platform", color: "#5E6AD2", icon: "Rocket" },
  { id: "linear-team-2", key: "DES", name: "Design systems", color: null, icon: null },
];

const LINEAR_TEAMS_BODY = {
  data: {
    teams: {
      nodes: [LINEAR_TEAMS[0], { id: "linear-team-2", key: "DES", name: "Design systems" }],
    },
  },
};

const activeGithubIntegration = {
  id: "integration_1",
  organizationId: "org_1",
  status: "Active",
  githubProviderSpecifics: {
    installationId: "1001",
    accessToken: "ghs_installation_token",
    expiresAt: new Date(0),
  },
  linearProviderSpecifics: null,
};

const activeLinearIntegration = {
  id: "integration_2",
  organizationId: "org_1",
  status: "Active",
  githubProviderSpecifics: null,
  linearProviderSpecifics: {
    accessToken: "lin_oauth_token",
    refreshToken: "lin_refresh_token",
    expiresAt: new Date(0),
  },
};

interface UpsertCall {
  readonly where: unknown;
  readonly create: Record<string, unknown>;
  readonly update: Record<string, unknown>;
}

interface ScheduledJobCall {
  readonly jobId: string;
  readonly request: Record<string, unknown>;
}

interface DependencyOptions {
  readonly onBegin: (call: BeginWorkspaceIntegrationOptions) => void;
  readonly integration: unknown;
  readonly onRequest: (url: string) => void;
  readonly onAuthorization?: (authorization: string | undefined) => void;
  readonly onSchedule?: (call: ScheduledJobCall) => void;
  readonly record?: unknown;
  readonly onUpsert?: (call: UpsertCall) => void;
  readonly resolveGithub?: GithubReferences["resolve"];
  readonly searchGithub?: GithubReferences["search"];
  readonly resolveGranola?: GranolaReferences["resolve"];
  readonly resolveLinear?: LinearIssues["resolve"];
  readonly searchLinear?: LinearIssues["search"];
  readonly resolveWeb?: WebReferences["resolve"];
  readonly resolveReintersect?: ReintersectReferences["resolve"];
  readonly webPage?: unknown;
  readonly onScheduleCrawl?: (call: ScheduleWebPageCrawlOptions) => void;
  readonly responseBody?: unknown;
  readonly stored?: ReadonlyArray<unknown>;
  readonly sharedCall?: SharedCallFixture;
}

interface SharedCallFixture {
  readonly id: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly recapShareToken: string;
  readonly timelineOriginMs: bigint | null;
}

interface CallLookup {
  readonly where: { readonly id?: string; readonly organizationId?: string };
}

interface ShareTokenLookup {
  readonly where: { readonly recapShareToken?: string };
}

const dependencies = ({
  onBegin,
  integration,
  onRequest,
  onAuthorization,
  onSchedule,
  record = null,
  onUpsert,
  resolveGithub,
  searchGithub,
  resolveGranola,
  resolveLinear,
  searchLinear,
  resolveWeb,
  resolveReintersect,
  webPage = null,
  onScheduleCrawl,
  responseBody = {},
  stored = [],
  sharedCall,
}: DependencyOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      onRequest(request.url);
      onAuthorization?.(request.headers.authorization);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(responseBody), {
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }),
  );

  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: unknown) => effect,
    $queryRaw: () => Effect.succeed([]),
    member: { findUnique: () => Effect.succeed({ userId: "user_1" }) },
    connectorResource: {
      findFirst: () => Effect.succeed(null),
      findMany: () => Effect.succeed(stored),
      findUnique: () => Effect.succeed(record),
      update: () => Effect.succeed({ id: "resource_1" }),
      delete: () => Effect.succeed({ id: "resource_1" }),
      upsert: (call: UpsertCall) => {
        onUpsert?.(call);

        return Effect.succeed({ id: "resource_1" });
      },
    },
    postResource: {
      findMany: () => Effect.succeed([]),
      updateMany: () => Effect.succeed({ count: 0 }),
    },
    webPage: { findUnique: () => Effect.succeed(null) },
    callInvite: { findUnique: () => Effect.succeed(null) },
    call: {
      findUnique: ({ where }: ShareTokenLookup) =>
        Effect.succeed(
          sharedCall && where.recapShareToken === sharedCall.recapShareToken
            ? {
                id: sharedCall.id,
                status: "ended",
                processingStatus: "ready",
                summary: { headline: "Pricing" },
                recapSharedById: "member_2",
              }
            : null,
        ),
      findFirst: ({ where }: CallLookup) =>
        Effect.succeed(
          sharedCall &&
            where.id === sharedCall.id &&
            where.organizationId === sharedCall.organizationId
            ? {
                postId: sharedCall.postId,
                timelineOriginMs: sharedCall.timelineOriginMs,
                team: { slug: sharedCall.teamSlug },
              }
            : null,
        ),
    },
    workspaceIntegration: {
      findUnique: () => Effect.succeed(integration),
      update: () => Effect.succeed({ id: "integration_2" }),
    },
  } as never);
  const referenceLayers = Layer.mergeAll(
    Layer.succeed(
      GithubReferences,
      GithubReferences.make({
        resolve: resolveGithub ?? (() => Effect.die("Unexpected GitHub lookup")),
        readMaterial: () => Effect.die("Unexpected GitHub material read"),
        search: searchGithub ?? (() => Effect.die("Unexpected GitHub search")),
      }),
    ),
    Layer.succeed(
      GranolaReferences,
      GranolaReferences.make({
        resolve: resolveGranola ?? (() => Effect.die("Unexpected Granola lookup")),
        readNoteMaterial: () => Effect.die("Unexpected Granola material read"),
      }),
    ),
    Layer.succeed(
      LinearIssues,
      LinearIssues.make({
        resolve: resolveLinear ?? (() => Effect.die("Unexpected Linear lookup")),
        search: searchLinear ?? (() => Effect.die("Unexpected Linear search")),
        resolveProject: () => Effect.die("Unexpected Linear project lookup"),
        resolveCycle: () => Effect.die("Unexpected Linear cycle lookup"),
        readIssueMaterial: () => Effect.die("Unexpected Linear material read"),
      }),
    ),
    Layer.succeed(
      WebReferences,
      WebReferences.make({
        resolve: resolveWeb ?? (() => Effect.die("Unexpected web lookup")),
      }),
    ),
    Layer.succeed(
      ReintersectReferences,
      ReintersectReferences.make({
        resolve: resolveReintersect ?? (() => Effect.die("Unexpected Reintersect lookup")),
      }),
    ),
  );

  return Layer.mergeAll(
    http,
    prisma,
    referenceLayers,
    GranolaClient.Default.pipe(Layer.provide(http)),
    ConnectorResources.Default.pipe(Layer.provide(Layer.merge(prisma, referenceLayers))),
    Layer.succeed(BackgroundJobs, ((jobId: string, request: Record<string, unknown>) =>
      Effect.sync(() => {
        onSchedule?.({ jobId, request });
      })) as unknown as Context.Tag.Service<typeof BackgroundJobs>),
    Layer.succeed(WorkspaceIntegrations, {
      begin: (call: BeginWorkspaceIntegrationOptions) => {
        onBegin(call);

        return Effect.succeed({ authorizeUrl: "https://github.com/apps/test/installations/new" });
      },
      ensureFreshForOrg: () => Effect.succeed([]),
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
    Layer.succeed(WebPages, {
      read: () => Effect.succeed(Option.fromNullable(webPage)),
    } as unknown as WebPages),
    Layer.succeed(WebPageCrawlScheduler, {
      scheduleCrawl: (call) => Effect.sync(() => onScheduleCrawl?.(call)),
    }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    AnalyticsTestLayer,
    AppSecretsEncryptionTestLayer,
    KeyValueStore.layerMemory,
    Layer.succeed(RedisClientService, { expire: () => Effect.succeed(true) } as never),
  );
};

const noop = () => {};

const RESOLVED_ISSUE = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: "Demo",
  description: null,
  status: "Done",
  assignee: null,
  priority: null,
  project: null,
  statusType: "completed" as const,
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
};

const GRANOLA_NOTE_ID = "not_1d3tmYTlCICgjy";

const GRANOLA_SHARE_TOKEN = "0c4181d7-a28c-4fa7-ac9a-736ac983924c";

const GRANOLA_SHARE_TARGET = {
  provider: "granola" as const,
  kind: "share" as const,
  identifier: GRANOLA_SHARE_TOKEN,
  url: `https://notes.granola.ai/t/${GRANOLA_SHARE_TOKEN}`,
};

const GRANOLA_NOTE_TARGET = {
  provider: "granola" as const,
  kind: "note" as const,
  identifier: GRANOLA_NOTE_ID,
  url: `https://notes.granola.ai/d/${GRANOLA_NOTE_ID}`,
};

const GRANOLA_NOTE_DETAILS = {
  provider: "granola" as const,
  identifier: GRANOLA_NOTE_ID,
  url: `https://notes.granola.ai/d/${GRANOLA_NOTE_ID}`,
  title: "Quarterly yoghurt budget review",
  description: null,
  noteId: GRANOLA_NOTE_ID,
  folderIds: [],
};

const runBegin = (role: string, onBegin: (call: BeginWorkspaceIntegrationOptions) => void) =>
  IntegrationsRPC.accessHandler("BeginWorkspaceIntegration").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as (payload: {
          provider: string;
        }) => Effect.Effect<{ authorizeUrl: string }, { _tag: string }>
      )({ provider: "Github" }),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(
          dependencies({
            onBegin,
            integration: null,
            onRequest: noop,
            responseBody: GITHUB_REPOSITORIES_BODY,
          }),
        ),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
    Effect.provideService(CurrentOrgAndMember, orgFor(role)),
  );

interface WorkspaceRepository {
  readonly id: number;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

const runListRepositories = (role: string, onRequest: (url: string) => void) =>
  IntegrationsRPC.accessHandler("ListWorkspaceGithubRepositories").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as () => Effect.Effect<
          { repositories: ReadonlyArray<WorkspaceRepository> },
          { _tag: string }
        >
      )(),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(
          dependencies({
            onBegin: noop,
            integration: activeGithubIntegration,
            onRequest,
            responseBody: GITHUB_REPOSITORIES_BODY,
          }),
        ),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
    Effect.provideService(CurrentOrgAndMember, orgFor(role)),
  );

interface ListLinearTeamsOptions {
  readonly integration: unknown;
  readonly responseBody: unknown;
  readonly onRequest: (url: string) => void;
  readonly onAuthorization?: (authorization: string | undefined) => void;
}

const runListLinearTeams = ({
  integration,
  responseBody,
  onRequest,
  onAuthorization,
}: ListLinearTeamsOptions) =>
  IntegrationsRPC.accessHandler("ListWorkspaceLinearTeams").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as () => Effect.Effect<
          unknown,
          { _tag: string; cause: { _tag: string } }
        >
      )(),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(
          dependencies({ onBegin: noop, integration, onRequest, onAuthorization, responseBody }),
        ),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor("owner")),
    Effect.provideService(CurrentOrgAndMember, orgFor("owner")),
  );

interface LinearEmojiOptions {
  readonly integration: unknown;
  readonly onRequest: (url: string) => void;
  readonly operation: "ReadWorkspaceLinearEmoji" | "ProvisionWorkspaceLinearEmoji";
  readonly responseBody: unknown;
  readonly role?: string;
}

const runLinearEmoji = ({
  integration,
  onRequest,
  operation,
  responseBody,
  role = "owner",
}: LinearEmojiOptions) =>
  IntegrationsRPC.accessHandler(operation).pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as () => Effect.Effect<
          { present: boolean },
          { _tag: string; cause: { _tag: string } }
        >
      )(),
    ),
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(dependencies({ onBegin: noop, integration, onRequest, responseBody })),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
    Effect.provideService(CurrentOrgAndMember, orgFor(role)),
  );

const LINEAR_EMOJI = {
  id: "emoji-1",
  name: "reintersect",
  url: "https://uploads.linear.app/emoji/reintersect.png",
};

describe("integrations.workspaceLinearEmoji", () => {
  it.effect("reports the emoji an owner already has in their Linear workspace", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const result = yield* runLinearEmoji({
        integration: activeLinearIntegration,
        onRequest: (url) => urls.push(url),
        operation: "ReadWorkspaceLinearEmoji",
        responseBody: { data: { emojis: { nodes: [LINEAR_EMOJI] } } },
      });

      expect(result).toStrictEqual({ present: true });
      expect(urls).toStrictEqual(["https://api.linear.app/graphql"]);
    }),
  );

  it.effect("reports a deleted emoji as missing", () =>
    Effect.gen(function* () {
      const result = yield* runLinearEmoji({
        integration: activeLinearIntegration,
        onRequest: noop,
        operation: "ReadWorkspaceLinearEmoji",
        responseBody: { data: { emojis: { nodes: [] } } },
      });

      expect(result).toStrictEqual({ present: false });
    }),
  );

  it.effect("refuses a plain member before calling Linear", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const error = yield* runLinearEmoji({
        integration: activeLinearIntegration,
        onRequest: (url) => urls.push(url),
        operation: "ProvisionWorkspaceLinearEmoji",
        responseBody: { data: { emojis: { nodes: [] } } },
        role: "member",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(urls).toHaveLength(0);
    }),
  );

  it.effect("provisions idempotently when the emoji is already there", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const result = yield* runLinearEmoji({
        integration: activeLinearIntegration,
        onRequest: (url) => urls.push(url),
        operation: "ProvisionWorkspaceLinearEmoji",
        responseBody: { data: { emojis: { nodes: [LINEAR_EMOJI] } } },
      });

      expect(result).toStrictEqual({ present: true });
      expect(urls).toStrictEqual(["https://api.linear.app/graphql"]);
    }),
  );

  it.effect("answers not-configured when Linear is not connected to the workspace", () =>
    Effect.gen(function* () {
      const error = yield* runLinearEmoji({
        integration: null,
        onRequest: noop,
        operation: "ProvisionWorkspaceLinearEmoji",
        responseBody: { data: { emojis: { nodes: [] } } },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("IntegrationError");
      expect(error.cause._tag).toBe("IntegrationNotConfiguredCause");
    }),
  );
});

describe("integrations.beginWorkspaceIntegration", () => {
  it.effect("lets an owner begin a workspace integration for their org", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const result = yield* runBegin("owner", (call) => calls.push(call));

      expect(result.authorizeUrl).toContain("installations/new");
      expect(calls).toStrictEqual([
        { orgId: "org_1", memberId: "member_1", provider: "Github", returnTo: null },
      ]);
    }),
  );

  it.effect("lets an admin begin a workspace integration", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      yield* runBegin("admin", (call) => calls.push(call));

      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("refuses a plain member before touching the provider", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const error = yield* runBegin("member", (call) => calls.push(call)).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(calls).toHaveLength(0);
    }),
  );
});

describe("integrations.listWorkspaceGithubRepositories", () => {
  it.effect("returns the installation repositories for an owner", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const result = yield* runListRepositories("owner", (url) => urls.push(url));

      expect(result.repositories).toStrictEqual([
        { id: 11, fullName: "reintersect/reintersect", defaultBranch: "dev", private: true },
        { id: 22, fullName: "reintersect/docs", defaultBranch: "main", private: false },
      ]);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain("/installation/repositories");
    }),
  );

  it.effect("refuses a plain member before calling GitHub", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const error = yield* runListRepositories("member", (url) => urls.push(url)).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(urls).toHaveLength(0);
    }),
  );
});

describe("integrations.listWorkspaceLinearTeams", () => {
  it.effect("returns the teams Linear listed, defaulting a missing color and icon to null", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const result = yield* runListLinearTeams({
        integration: activeLinearIntegration,
        responseBody: LINEAR_TEAMS_BODY,
        onRequest: (url) => urls.push(url),
      });

      expect(result).toStrictEqual({ teams: LINEAR_TEAMS });
      expect(urls).toStrictEqual(["https://api.linear.app/graphql"]);
    }),
  );

  it.effect("opens a sealed workspace token before calling Linear", () =>
    Effect.gen(function* () {
      const authorizations: Array<string | undefined> = [];
      const linearProviderSpecifics = yield* sealIntegrationSecrets(
        { tier: "workspace", ownerId: "org_1", provider: "Linear" },
        activeLinearIntegration.linearProviderSpecifics,
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

      const result = yield* runListLinearTeams({
        integration: { ...activeLinearIntegration, linearProviderSpecifics },
        responseBody: LINEAR_TEAMS_BODY,
        onRequest: noop,
        onAuthorization: (authorization) => authorizations.push(authorization),
      });

      expect(isSealedSecret(linearProviderSpecifics.accessToken)).toBe(true);
      expect(result).toStrictEqual({ teams: LINEAR_TEAMS });
      expect(authorizations).toStrictEqual(["Bearer lin_oauth_token"]);
    }),
  );

  it.effect("fails with the not-configured cause when Linear is missing or inactive", () =>
    Effect.gen(function* () {
      const urls: string[] = [];

      const missing = yield* runListLinearTeams({
        integration: null,
        responseBody: LINEAR_TEAMS_BODY,
        onRequest: (url) => urls.push(url),
      }).pipe(Effect.flip);
      const inactive = yield* runListLinearTeams({
        integration: { ...activeLinearIntegration, status: "Revoked" },
        responseBody: LINEAR_TEAMS_BODY,
        onRequest: (url) => urls.push(url),
      }).pipe(Effect.flip);

      expect(missing._tag).toBe("IntegrationError");
      expect(missing.cause._tag).toBe("IntegrationNotConfiguredCause");
      expect(inactive._tag).toBe("IntegrationError");
      expect(inactive.cause._tag).toBe("IntegrationNotConfiguredCause");
      expect(urls).toHaveLength(0);
    }),
  );

  it.effect("fails when Linear answers with a GraphQL error body", () =>
    Effect.gen(function* () {
      const error = yield* runListLinearTeams({
        integration: activeLinearIntegration,
        responseBody: { errors: [{ message: "unauthorised" }] },
        onRequest: noop,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("IntegrationError");
      expect(error.cause._tag).toBe("IntegrationUpstreamCause");
    }),
  );
});

describe("integrations.resolveExternalReference", () => {
  it.effect("searches only the authenticated workspace for a paid member", () =>
    Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("SearchLinearIssues");
      const result = yield* handler(
        { query: "demo", filter: "assigned", cursor: "native-cursor" },
        Headers.empty,
      );

      expect(result.issues).toEqual([]);
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              searchLinear: ({ orgId, query, filter, memberId, cursor }) => {
                expect(orgId).toBe("org_1");
                expect(query).toBe("demo");
                expect(filter).toBe("assigned");
                expect(memberId).toBe(orgFor("member").member.id);
                expect(cursor).toBe("native-cursor");

                return Effect.succeed({ issues: [], nextCursor: null });
              },
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );
  it.effect("lets a paid member resolve using only the authenticated workspace", () =>
    Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");
      const result = yield* handler(
        { target: { provider: "linear", identifier: "REI-123" } },
        Headers.empty,
      );

      expect(result).toMatchObject({ identifier: "REI-123" });
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              resolveLinear: ({ orgId, target }) => {
                expect(orgId).toBe("org_1");
                expect(target).toEqual({ provider: "linear", identifier: "REI-123" });

                return Effect.succeed({
                  provider: "linear",
                  identifier: "REI-123",
                  url: "https://linear.app/acme/issue/REI-123",
                  title: "Demo",
                  description: null,
                  status: null,
                  assignee: null,
                  priority: null,
                  project: null,
                  statusType: null,
                  statusColor: null,
                  priorityValue: null,
                  teamName: null,
                  updatedAt: null,
                });
              },
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("persists the resolved reference before it answers", () => {
    const upserts: UpsertCall[] = [];

    return Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");

      yield* handler({ target: { provider: "linear", identifier: "REI-123" } }, Headers.empty);

      expect(upserts).toHaveLength(1);
      expect(upserts[0]?.where).toStrictEqual({
        organizationId_externalRef: {
          organizationId: "org_1",
          externalRef: "linear:issue:REI-123",
        },
      });
      expect(upserts[0]?.update).toMatchObject({
        goneAt: null,
        resolveAttempts: 0,
        resolveAttemptedAt: null,
        state: "Done",
        title: "Demo",
        url: "https://linear.app/acme/issue/REI-123",
      });
      expect(upserts[0]?.create).toMatchObject({
        organizationId: "org_1",
        provider: "Linear",
        externalRef: "linear:issue:REI-123",
      });
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              onUpsert: (call) => upserts.push(call),
              resolveLinear: () => Effect.succeed(RESOLVED_ISSUE),
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    );
  });

  it.effect("asks for a context refresh when the stored record changed", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");

      yield* handler({ target: { provider: "linear", identifier: "REI-123" } }, Headers.empty);

      expect(scheduled).toEqual([
        {
          jobId: "refresh-reference-contexts",
          request: expect.objectContaining({
            payload: { organizationId: "org_1", externalRef: "linear:issue:REI-123" },
            delay: 30_000,
            deduplication: expect.objectContaining({
              id: "reference-contexts-refresh:org_1:linear:issue:REI-123",
              ttl: 60_000,
            }),
          }),
        },
      ]);
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              onSchedule: (call) => scheduled.push(call),
              resolveLinear: () => Effect.succeed(RESOLVED_ISSUE),
              stored: [
                {
                  externalRef: "linear:issue:REI-123",
                  title: "Demo before the rename",
                  description: "",
                  state: "Done",
                  details: {},
                  authorLogin: null,
                  authorName: null,
                  authorAvatarUrl: null,
                },
              ],
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    );
  });

  it.effect("asks for no context refresh for a record it stores for the first time", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");

      yield* handler({ target: { provider: "linear", identifier: "REI-123" } }, Headers.empty);

      expect(scheduled).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              onSchedule: (call) => scheduled.push(call),
              resolveLinear: () => Effect.succeed(RESOLVED_ISSUE),
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    );
  });

  it.effect("answers a Granola share with the note it names and stores that note", () => {
    const upserts: UpsertCall[] = [];

    return Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");

      const result = yield* handler({ target: GRANOLA_SHARE_TARGET }, Headers.empty);

      expect(result).toStrictEqual(GRANOLA_NOTE_DETAILS);
      expect(upserts[0]?.where).toStrictEqual({
        organizationId_externalRef: {
          organizationId: "org_1",
          externalRef: `granola:note:${GRANOLA_NOTE_ID}`,
        },
      });
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              onUpsert: (call) => upserts.push(call),
              resolveGranola: ({ target }) => {
                expect(target).toStrictEqual(GRANOLA_SHARE_TARGET);

                return Effect.succeed({
                  details: GRANOLA_NOTE_DETAILS,
                  target: GRANOLA_NOTE_TARGET,
                });
              },
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    );
  });

  it.effect("serves a workspace that never paid", () =>
    Effect.gen(function* () {
      const handler = yield* IntegrationsRPC.accessHandler("ResolveExternalReference");
      const result = yield* handler(
        { target: { provider: "linear", identifier: "REI-123" } },
        Headers.empty,
      );

      expect(result).toMatchObject({ identifier: "REI-123" });
    }).pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({
              onBegin: noop,
              integration: null,
              onRequest: noop,
              resolveLinear: () => Effect.succeed(RESOLVED_ISSUE),
            }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );
});

const REFRESH_NOW = new Date("2026-09-22T12:00:00.000Z");

const LINEAR_ISSUE_TARGET = { provider: "linear" as const, identifier: "REI-123" };

const LINEAR_ISSUE_REF = "linear:issue:REI-123";

interface RefreshAnswer {
  readonly status: string;
  readonly syncedAt: Date | null;
  readonly retryAt: Date | null;
}

const refreshReference = (options: Omit<DependencyOptions, "onBegin" | "onRequest">) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(REFRESH_NOW.getTime());

    const handler = yield* IntegrationsRPC.accessHandler("RefreshExternalReference");

    return (yield* handler({ target: LINEAR_ISSUE_TARGET }, Headers.empty)) as RefreshAnswer;
  }).pipe(
    Effect.provide(
      IntegrationsRPCLive.pipe(
        Layer.provide(dependencies({ onBegin: noop, onRequest: noop, ...options })),
      ),
    ),
    Effect.provideService(CurrentOrgAndMember, orgFor("member")),
  );

const linearCooldownMetadata = (rateLimitedUntil: string) => ({
  metadata: {
    linear: { emojiId: null, emojiProvisionedAt: null, rateLimitedUntil },
  },
});

describe("integrations.refreshExternalReference", () => {
  it.effect("resolves and persists a reference the ledger has never seen", () => {
    const upserts: UpsertCall[] = [];
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const answer = yield* refreshReference({
        integration: null,
        record: null,
        onSchedule: (call) => scheduled.push(call),
        onUpsert: (call) => upserts.push(call),
        resolveLinear: () => Effect.succeed(RESOLVED_ISSUE),
      });

      expect(answer).toStrictEqual({
        status: "resolved",
        syncedAt: REFRESH_NOW,
        retryAt: null,
      });
      expect(upserts).toHaveLength(1);
      expect(scheduled).toStrictEqual([]);
    });
  });

  it.effect("answers fresh for a record the worker read inside the floor", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const syncedAt = new Date(REFRESH_NOW.getTime() - 10_000);
      const answer = yield* refreshReference({
        integration: null,
        record: { syncedAt },
        onSchedule: (call) => scheduled.push(call),
        resolveLinear: () => Effect.die("A fresh record must never reach the provider"),
      });

      expect(answer).toStrictEqual({ status: "fresh", syncedAt, retryAt: null });
      expect(scheduled).toStrictEqual([]);
    });
  });

  it.effect("answers cooling while the provider is throttling the workspace", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const syncedAt = new Date(REFRESH_NOW.getTime() - 5 * 60 * 1000);
      const retryAt = new Date(REFRESH_NOW.getTime() + 15 * 60 * 1000);
      const answer = yield* refreshReference({
        integration: linearCooldownMetadata(retryAt.toISOString()),
        record: { syncedAt },
        onSchedule: (call) => scheduled.push(call),
        resolveLinear: () => Effect.die("A cooling provider must never be read"),
      });

      expect(answer).toStrictEqual({ status: "cooling", syncedAt, retryAt });
      expect(scheduled).toStrictEqual([]);
    });
  });

  it.effect(
    "answers cooling for a reference the ledger has never seen while the provider cools",
    () => {
      const scheduled: ScheduledJobCall[] = [];
      const upserts: UpsertCall[] = [];

      return Effect.gen(function* () {
        const retryAt = new Date(REFRESH_NOW.getTime() + 15 * 60 * 1000);
        const answer = yield* refreshReference({
          integration: linearCooldownMetadata(retryAt.toISOString()),
          record: null,
          onSchedule: (call) => scheduled.push(call),
          onUpsert: (call) => upserts.push(call),
          resolveLinear: () => Effect.die("A cooling provider must never be read"),
        });

        expect(answer).toStrictEqual({ status: "cooling", syncedAt: null, retryAt });
        expect(scheduled).toStrictEqual([]);
        expect(upserts).toStrictEqual([]);
      });
    },
  );

  it.effect("schedules one viewer sync once the cooldown has run out", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const syncedAt = new Date(REFRESH_NOW.getTime() - 5 * 60 * 1000);
      const answer = yield* refreshReference({
        integration: linearCooldownMetadata(new Date(REFRESH_NOW.getTime() - 1000).toISOString()),
        record: { syncedAt },
        onSchedule: (call) => scheduled.push(call),
        resolveLinear: () => Effect.die("A scheduled refresh must never read the provider"),
      });

      expect(answer).toStrictEqual({ status: "scheduled", syncedAt, retryAt: null });
      expect(scheduled).toStrictEqual([
        {
          jobId: "sync-connector-resource",
          request: expect.objectContaining({
            payload: {
              organizationId: "org_1",
              externalRef: LINEAR_ISSUE_REF,
              reason: "viewer",
            },
            deduplication: { id: `sync-connector-resource:org_1:${LINEAR_ISSUE_REF}` },
          }),
        },
      ]);
    });
  });

  it.effect("schedules one viewer sync for a record no provider cooldown covers", () => {
    const scheduled: ScheduledJobCall[] = [];

    return Effect.gen(function* () {
      const answer = yield* refreshReference({
        integration: null,
        record: { syncedAt: null },
        onSchedule: (call) => scheduled.push(call),
        resolveLinear: () => Effect.die("A scheduled refresh must never read the provider"),
      });

      expect(answer).toStrictEqual({ status: "scheduled", syncedAt: null, retryAt: null });
      expect(scheduled.map(({ jobId }) => jobId)).toStrictEqual(["sync-connector-resource"]);
    });
  });
});

const WEB_TARGET = {
  provider: "web" as const,
  kind: "page" as const,
  identifier: "https://example.com/a",
  url: "https://example.com/a?utm_source=x",
};

const WEB_DETAILS = {
  ...WEB_TARGET,
  title: "",
  description: null,
  webPageId: "web_page_1",
  host: "example.com",
  siteName: null,
  ogType: null,
  publishedAt: null,
  author: null,
  lang: null,
  contentType: null,
  canonicalUrl: null,
  finalUrl: null,
  image: null,
  favicon: null,
  crawlStatus: "pending" as const,
  failure: null,
  fetchedAt: null,
};

const REINTERSECT_TARGET = {
  provider: "reintersect" as const,
  kind: "post" as const,
  identifier: "post_1",
  url: "https://app.reintersect.com/circles/acme/posts/post_1",
};

const RESTRICTED_POST: Effect.Effect.Success<ReturnType<ReintersectReferences["resolve"]>> = {
  ...REINTERSECT_TARGET,
  access: "restricted",
  title: "Conversation",
  description: null,
};

const MEMBER_SESSION = { memberId: "member_1", orgId: "org_1", userId: "user_1" };

const HOUR_MS = 60 * 60 * 1000;

const webPageRow = (overrides: Record<string, unknown>) => ({
  id: "web_page_1",
  normalizedUrl: WEB_TARGET.identifier,
  url: WEB_TARGET.url,
  status: "Ready",
  failure: null,
  fetchedAt: new Date(REFRESH_NOW.getTime() - HOUR_MS),
  attempts: 1,
  favicon: null,
  ...overrides,
});

type ReferenceDependencies = Omit<DependencyOptions, "onBegin" | "onRequest" | "integration">;

const withReferences =
  (options: ReferenceDependencies) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provide(
        IntegrationsRPCLive.pipe(
          Layer.provide(
            dependencies({ onBegin: noop, integration: null, onRequest: noop, ...options }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    );

const resolveTarget = (target: typeof WEB_TARGET | typeof REINTERSECT_TARGET) =>
  IntegrationsRPC.accessHandler("ResolveExternalReference").pipe(
    Effect.flatMap((handler) => handler({ target }, Headers.empty)),
  );

const refreshTarget = (target: typeof WEB_TARGET | typeof REINTERSECT_TARGET) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(REFRESH_NOW.getTime());

    const handler = yield* IntegrationsRPC.accessHandler("RefreshExternalReference");

    return (yield* handler({ target }, Headers.empty)) as RefreshAnswer;
  });

const CRAWL_STARTING_PAGES = [
  { name: "a page no one has saved", webPage: null },
  {
    name: "a page older than a week",
    webPage: webPageRow({ fetchedAt: new Date(REFRESH_NOW.getTime() - 8 * 24 * HOUR_MS) }),
  },
];

const CRAWLED_OR_PENDING_PAGES = [
  { name: "a page crawled inside the week", webPage: webPageRow({}) },
  {
    name: "a page whose first crawl is still pending",
    webPage: webPageRow({ status: "Pending", fetchedAt: null, attempts: 0 }),
  },
];

describe("integrations.resolveExternalReference for web and Reintersect", () => {
  it.effect("resolves and persists a web link for the member viewing it", () => {
    const calls: Parameters<WebReferences["resolve"]>[0][] = [];
    const upserts: UpsertCall[] = [];

    return Effect.gen(function* () {
      const result = yield* resolveTarget(WEB_TARGET);

      expect(result).toStrictEqual(WEB_DETAILS);
      expect(calls).toStrictEqual([
        { orgId: "org_1", target: WEB_TARGET, requestedBy: MEMBER_SESSION, trigger: "viewer" },
      ]);
      expect(upserts).toHaveLength(1);
      expect(upserts[0]?.create).toMatchObject({
        organizationId: "org_1",
        provider: "Web",
        externalRef: `web:${WEB_TARGET.identifier}`,
      });
    }).pipe(
      withReferences({
        onUpsert: (call) => upserts.push(call),
        resolveWeb: (call) => {
          calls.push(call);

          return Effect.succeed(WEB_DETAILS);
        },
      }),
    );
  });

  it.effect.each(CRAWL_STARTING_PAGES)(
    "refuses the 121st lookup inside an hour that starts a crawl of $name",
    ({ webPage }) => {
      const calls: Parameters<WebReferences["resolve"]>[0][] = [];

      return Effect.gen(function* () {
        yield* TestClock.setTime(REFRESH_NOW.getTime());
        yield* Effect.forEach(Array.range(1, 120), () => resolveTarget(WEB_TARGET), {
          discard: true,
        });

        const exit = yield* Effect.exit(resolveTarget(WEB_TARGET));
        const failure = Exit.isFailure(exit)
          ? Option.getOrUndefined(Cause.failureOption(exit.cause))
          : undefined;

        expect(failure).toBeInstanceOf(ExternalReferenceRateLimited);
        expect(failure).toMatchObject({
          message: "Too many link lookups. Try again in a few minutes.",
        });
        expect((failure as ExternalReferenceRateLimited).retryAt).toBeGreaterThan(0);
        expect(calls).toHaveLength(120);
      }).pipe(
        withReferences({
          webPage,
          resolveWeb: (call) => {
            calls.push(call);

            return Effect.succeed(WEB_DETAILS);
          },
        }),
      );
    },
  );

  it.effect.each(CRAWLED_OR_PENDING_PAGES)("charges no lookup to resolve $name", ({ webPage }) => {
    const calls: Parameters<WebReferences["resolve"]>[0][] = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(REFRESH_NOW.getTime());
      yield* Effect.forEach(Array.range(1, 121), () => resolveTarget(WEB_TARGET), {
        discard: true,
      });

      expect(calls).toHaveLength(121);
    }).pipe(
      withReferences({
        webPage,
        resolveWeb: (call) => {
          calls.push(call);

          return Effect.succeed(WEB_DETAILS);
        },
      }),
    );
  });

  it.effect("passes the member session so a restricted Reintersect row stays restricted", () => {
    const calls: Parameters<ReintersectReferences["resolve"]>[0][] = [];

    return Effect.gen(function* () {
      const result = yield* resolveTarget(REINTERSECT_TARGET);

      expect(result).toStrictEqual(RESTRICTED_POST);
      expect(calls).toStrictEqual([
        { orgId: "org_1", target: REINTERSECT_TARGET, session: MEMBER_SESSION },
      ]);
    }).pipe(
      withReferences({
        resolveReintersect: (call) => {
          calls.push(call);

          return Effect.succeed(RESTRICTED_POST);
        },
      }),
    );
  });
});

const SHARE_TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SHARED_CALL: SharedCallFixture = {
  id: "call_1",
  organizationId: "org_1",
  postId: "post_1",
  teamSlug: "acme",
  recapShareToken: SHARE_TOKEN,
  timelineOriginMs: 1_790_000_000_000n,
};

const SHARED_RECAP = "/circles/acme/conversation/post_1/call/call_1/summary";

const FULL_CALL = {
  provider: "reintersect" as const,
  kind: "call" as const,
  access: "full" as const,
  identifier: "call_1",
  title: "Pricing with Northwind",
  description: null,
  postId: "post_1",
  circleId: "team_1",
};

const restrictedCall = (
  url: string,
): Effect.Effect.Success<ReturnType<ReintersectReferences["resolve"]>> => ({
  provider: "reintersect",
  kind: "call",
  access: "restricted",
  identifier: "call_1",
  url,
  title: "Call",
  description: null,
});

const resolveShareLink = (url: string) =>
  IntegrationsRPC.accessHandler("ResolveCallShareLink").pipe(
    Effect.flatMap((handler) => handler({ url }, Headers.empty)),
  );

const shareLinkFailure = (url: string) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(resolveShareLink(url));

    return Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : exit;
  });

describe("integrations.resolveCallShareLink", () => {
  it.effect("answers the call a readable share link names, without the link's anchor", () => {
    const calls: Parameters<ReintersectReferences["resolve"]>[0][] = [];

    return Effect.gen(function* () {
      const result = yield* resolveShareLink(
        `https://shared.reintersect.com/call/${SHARE_TOKEN}?segment=12`,
      );

      expect(result.details.url.endsWith(SHARED_RECAP)).toBe(true);
      expect(result.details.identifier).toBe("call_1");
      expect(result.timelineOriginMs).toBe(1_790_000_000_000);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.session).toStrictEqual(MEMBER_SESSION);
      expect(calls[0]?.target.url.endsWith(SHARED_RECAP)).toBe(true);
      expect(JSON.stringify(result)).not.toContain(SHARE_TOKEN);
    }).pipe(
      withReferences({
        sharedCall: SHARED_CALL,
        resolveReintersect: (call) => {
          calls.push(call);

          return Effect.succeed({ ...FULL_CALL, url: call.target.url });
        },
      }),
    );
  });

  it.effect("refuses a share link to a call whose circle the member cannot read", () =>
    Effect.gen(function* () {
      expect(
        yield* shareLinkFailure(`https://shared.reintersect.com/call/${SHARE_TOKEN}`),
      ).toBeInstanceOf(ExternalReferenceNotFound);
    }).pipe(
      withReferences({
        sharedCall: SHARED_CALL,
        resolveReintersect: ({ target }) => Effect.succeed(restrictedCall(target.url)),
      }),
    ),
  );

  it.effect("refuses a share link to another workspace's call before reading any reference", () =>
    Effect.gen(function* () {
      expect(
        yield* shareLinkFailure(`https://shared.reintersect.com/call/${SHARE_TOKEN}`),
      ).toBeInstanceOf(ExternalReferenceNotFound);
    }).pipe(withReferences({ sharedCall: { ...SHARED_CALL, organizationId: "org_2" } })),
  );

  it.effect("refuses an unknown token and a link that is not a share link", () =>
    Effect.gen(function* () {
      const unknown = "Zz1MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

      expect(
        yield* shareLinkFailure(`https://shared.reintersect.com/call/${unknown}`),
      ).toBeInstanceOf(ExternalReferenceNotFound);
      expect(
        yield* shareLinkFailure(`https://app.reintersect.com/call/${SHARE_TOKEN}`),
      ).toBeInstanceOf(ExternalReferenceNotFound);
    }).pipe(withReferences({ sharedCall: SHARED_CALL })),
  );
});

describe("integrations.refreshExternalReference for web and Reintersect", () => {
  it.effect("answers fresh for a page crawled inside the week", () => {
    const crawls: ScheduleWebPageCrawlOptions[] = [];
    const fetchedAt = new Date(REFRESH_NOW.getTime() - 24 * HOUR_MS);

    return Effect.gen(function* () {
      const answer = yield* refreshTarget(WEB_TARGET);

      expect(answer).toStrictEqual({ status: "fresh", syncedAt: fetchedAt, retryAt: null });
      expect(crawls).toStrictEqual([]);
    }).pipe(
      withReferences({
        webPage: webPageRow({ fetchedAt }),
        record: { syncedAt: fetchedAt },
        onScheduleCrawl: (call) => crawls.push(call),
      }),
    );
  });

  it.effect("answers cooling without a retry time for a blocked page", () => {
    const crawls: ScheduleWebPageCrawlOptions[] = [];
    const fetchedAt = new Date(REFRESH_NOW.getTime() - 3 * HOUR_MS);

    return Effect.gen(function* () {
      const answer = yield* refreshTarget(WEB_TARGET);

      expect(answer).toStrictEqual({ status: "cooling", syncedAt: fetchedAt, retryAt: null });
      expect(crawls).toStrictEqual([]);
    }).pipe(
      withReferences({
        webPage: webPageRow({ status: "Failed", failure: "blocked", fetchedAt }),
        record: { syncedAt: null },
        onScheduleCrawl: (call) => crawls.push(call),
      }),
    );
  });

  it.effect("answers cooling until the retry window ends for a recent transient failure", () => {
    const fetchedAt = new Date(REFRESH_NOW.getTime() - 10 * 60 * 1000);

    return Effect.gen(function* () {
      const answer = yield* refreshTarget(WEB_TARGET);

      expect(answer).toStrictEqual({
        status: "cooling",
        syncedAt: fetchedAt,
        retryAt: new Date(fetchedAt.getTime() + HOUR_MS),
      });
    }).pipe(
      withReferences({
        webPage: webPageRow({ status: "Failed", failure: "timeout", fetchedAt }),
        record: { syncedAt: null },
      }),
    );
  });

  it.effect("resolves a stale page the workspace has never stored", () => {
    const calls: Parameters<WebReferences["resolve"]>[0][] = [];
    const crawls: ScheduleWebPageCrawlOptions[] = [];

    return Effect.gen(function* () {
      const answer = yield* refreshTarget(WEB_TARGET);

      expect(answer).toStrictEqual({ status: "resolved", syncedAt: REFRESH_NOW, retryAt: null });
      expect(calls.map(({ trigger }) => trigger)).toStrictEqual(["viewer"]);
      expect(crawls).toStrictEqual([]);
    }).pipe(
      withReferences({
        webPage: webPageRow({ fetchedAt: new Date(REFRESH_NOW.getTime() - 8 * 24 * HOUR_MS) }),
        record: null,
        onScheduleCrawl: (call) => crawls.push(call),
        resolveWeb: (call) => {
          calls.push(call);

          return Effect.succeed(WEB_DETAILS);
        },
      }),
    );
  });

  it.effect("schedules one viewer crawl for a stale page the workspace stored", () => {
    const crawls: ScheduleWebPageCrawlOptions[] = [];
    const syncedAt = new Date(REFRESH_NOW.getTime() - 8 * 24 * HOUR_MS);

    return Effect.gen(function* () {
      const answer = yield* refreshTarget(WEB_TARGET);

      expect(answer).toStrictEqual({ status: "scheduled", syncedAt, retryAt: null });
      expect(crawls).toStrictEqual([
        { normalizedUrl: WEB_TARGET.identifier, requestedBy: MEMBER_SESSION, trigger: "viewer" },
      ]);
    }).pipe(
      withReferences({
        webPage: webPageRow({ fetchedAt: syncedAt }),
        record: { syncedAt },
        onScheduleCrawl: (call) => crawls.push(call),
      }),
    );
  });

  it.effect("answers fresh for a Reintersect reference without reading anything", () =>
    Effect.gen(function* () {
      const answer = yield* refreshTarget(REINTERSECT_TARGET);

      expect(answer).toStrictEqual({ status: "fresh", syncedAt: REFRESH_NOW, retryAt: null });
    }).pipe(withReferences({})),
  );
});

const LINEAR_ISSUE = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: "Confidential issue title",
  description: "Confidential issue description",
  status: null,
  assignee: "Sensitive assignee",
  priority: null,
  project: "Confidential project",
  statusType: null,
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
};

const resolveReference = IntegrationsRPC.accessHandler("ResolveExternalReference").pipe(
  Effect.flatMap((handler) => handler({ target: LINEAR_ISSUE }, Headers.empty)),
);

const searchReferences = IntegrationsRPC.accessHandler("SearchLinearIssues").pipe(
  Effect.flatMap((handler) =>
    handler({ query: "Confidential search text", filter: "assigned" }, Headers.empty),
  ),
);

interface LinearAnalyticsOptions {
  readonly resolveLinear?: LinearIssues["resolve"];
  readonly searchLinear?: LinearIssues["search"];
}

const linearAnalyticsLayer = (options: LinearAnalyticsOptions = {}) =>
  IntegrationsRPCLive.pipe(
    Layer.provideMerge(
      dependencies({ onBegin: noop, integration: null, onRequest: noop, ...options }),
    ),
  );

describe("external reference request analytics", () => {
  it.effect("records one successful search with safe counts, identity, filter, and latency", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* searchReferences;
      const events = yield* posthog.getCapturedEvents;

      expect(result.issues).toEqual([LINEAR_ISSUE]);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "external_reference_request_completed",
        distinctId: "user_1",
        groups: { organization: "org_1" },
        properties: {
          user_id: "user_1",
          member_id: "member_1",
          workspace_id: "org_1",
          provider: "linear",
          operation: "search",
          outcome: "success",
          failure_category: "none",
          search_filter: "assigned",
          result_count: 1,
          duration_ms: 125,
        },
      });
      expect(Object.keys(events[0]?.properties ?? {}).sort()).toEqual(
        [
          "app_version",
          "environment",
          "member_id",
          "surface",
          "user_id",
          "workspace_id",
          "product",
          "provider",
          "operation",
          "outcome",
          "failure_category",
          "search_filter",
          "result_count",
          "duration_ms",
        ].sort(),
      );
      expect(JSON.stringify(events)).not.toMatch(/Confidential|Sensitive|REI-123|linear\.app/);
    }).pipe(
      Effect.provide(
        linearAnalyticsLayer({
          searchLinear: () =>
            TestClock.adjust(125).pipe(Effect.as({ issues: [LINEAR_ISSUE], nextCursor: null })),
        }),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("records successful resolve without search properties", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* resolveReference;
      const events = yield* posthog.getCapturedEvents;

      expect(result).toEqual(LINEAR_ISSUE);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        operation: "resolve",
        outcome: "success",
        result_count: 1,
        failure_category: "none",
      });
      expect(events[0]?.properties).not.toHaveProperty("search_filter");
      expect(JSON.stringify(events)).not.toMatch(/Confidential|Sensitive|REI-123|linear\.app/);
    }).pipe(
      Effect.provide(linearAnalyticsLayer({ resolveLinear: () => Effect.succeed(LINEAR_ISSUE) })),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  const message = "Sensitive remote error with credentials and issue title";

  for (const [error, category] of [
    [new ExternalReferenceDisconnected({ message }), "disconnected"],
    [new ExternalReferenceNotFound({ message }), "not_found"],
    [new ExternalReferenceWorkspaceMismatch({ message }), "workspace_mismatch"],
    [new ExternalReferenceUnavailable({ message }), "unavailable"],
    [new ExternalReferenceInvalidTarget({ message }), "invalid_target"],
    [new LinearAccountRequired({ message }), "account_required"],
    [new LinearAccountWorkspaceMismatch({ message }), "account_workspace_mismatch"],
    [new ExternalReferenceRateLimited({ message, retryAt: 60_000 }), "rate_limited"],
  ] as const) {
    it.effect(
      `classifies ${category} once without changing the failure or leaking its message`,
      () =>
        Effect.gen(function* () {
          const posthog = yield* PosthogTest;
          const exit = yield* searchReferences.pipe(Effect.exit);
          const events = yield* posthog.getCapturedEvents;

          expect(Equal.equals(exit, Exit.fail(error))).toBe(true);
          expect(events).toHaveLength(1);
          expect(events[0]?.properties).toMatchObject({
            operation: "search",
            outcome: "failure",
            failure_category: category,
            result_count: 0,
          });
          expect(JSON.stringify(events)).not.toMatch(/Sensitive|credentials|Confidential|retryAt/);
        }).pipe(
          Effect.provide(linearAnalyticsLayer({ searchLinear: () => Effect.fail(error) })),
          Effect.provideService(CurrentOrgAndMember, orgFor("member")),
        ),
    );
  }

  it.effect("preserves successful reads when analytics delivery fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      expect(yield* resolveReference).toEqual(LINEAR_ISSUE);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(
      Effect.provide(linearAnalyticsLayer({ resolveLinear: () => Effect.succeed(LINEAR_ISSUE) })),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("preserves request failures when analytics delivery also fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      const exit = yield* resolveReference.pipe(Effect.exit);

      expect(Equal.equals(exit, Exit.fail(new ExternalReferenceUnavailable({ message })))).toBe(
        true,
      );
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(
      Effect.provide(
        linearAnalyticsLayer({
          resolveLinear: () => Effect.fail(new ExternalReferenceUnavailable({ message })),
        }),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("records cancellation once without turning it into a request error", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();

      return yield* Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const fiber = yield* Effect.fork(resolveReference);

        yield* Deferred.await(started);
        const exit = yield* Fiber.interrupt(fiber);
        const events = yield* posthog.getCapturedEvents;

        expect(Exit.isInterrupted(exit)).toBe(true);
        expect(events).toHaveLength(1);
        expect(events[0]?.properties).toMatchObject({
          operation: "resolve",
          outcome: "failure",
          failure_category: "interrupted",
          result_count: 0,
        });
      }).pipe(
        Effect.provide(
          linearAnalyticsLayer({
            resolveLinear: () =>
              Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
          }),
        ),
        Effect.provideService(CurrentOrgAndMember, orgFor("member")),
      );
    }),
  );

  const defect = new Error("Sensitive internal error");

  it.effect("preserves defects without recording raw exception text", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const exit = yield* resolveReference.pipe(Effect.exit);
      const events = yield* posthog.getCapturedEvents;

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.failureOption(exit.cause)).toEqual(Option.none());
        expect(Option.getOrUndefined(Cause.dieOption(exit.cause))).toMatchObject({
          name: "Error",
          message: defect.message,
        });
      }
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        operation: "resolve",
        outcome: "failure",
        failure_category: "unexpected",
        result_count: 0,
      });
      expect(JSON.stringify(events)).not.toContain("Sensitive");
    }).pipe(
      Effect.provide(linearAnalyticsLayer({ resolveLinear: () => Effect.die(defect) })),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );
});

const GITHUB_WORKFLOW = {
  provider: "github" as const,
  kind: "workflow" as const,
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo/actions/workflows/ci.yml",
  url: "https://github.com/acme/repo/actions/workflows/ci.yml",
  title: "Confidential CI",
  description: null,
  state: "active",
  path: ".github/workflows/ci.yml",
};

const githubAnalyticsLayer = (resolveGithub: GithubReferences["resolve"]) =>
  IntegrationsRPCLive.pipe(
    Layer.provideMerge(
      dependencies({ onBegin: noop, integration: null, onRequest: noop, resolveGithub }),
    ),
  );

const resolveGithubReference = IntegrationsRPC.accessHandler("ResolveExternalReference").pipe(
  Effect.flatMap((handler) => {
    const target = parseGithubReferenceUrl(GITHUB_WORKFLOW.url);

    if (!target) return Effect.die("Invalid fixture URL");
    return handler({ target }, Headers.empty);
  }),
);

describe("GitHub reference RPC", () => {
  it.effect("dispatches to GitHub for a regular member and records safe provider analytics", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const result = yield* resolveGithubReference;
      const events = yield* posthog.getCapturedEvents;

      expect(result).toEqual(GITHUB_WORKFLOW);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "external_reference_request_completed",
        properties: {
          provider: "github",
          operation: "resolve",
          outcome: "success",
          result_count: 1,
        },
      });
      expect(JSON.stringify(events)).not.toMatch(/Confidential|acme|github.com|ci.yml/);
    }).pipe(
      Effect.provide(
        githubAnalyticsLayer(({ orgId, target }) => {
          expect(orgId).toBe("org_1");
          expect(target.provider).toBe("github");
          return Effect.succeed(GITHUB_WORKFLOW);
        }),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("reports GitHub terminal failures without leaking provider details", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const failure = yield* resolveGithubReference.pipe(Effect.flip);
      const events = yield* posthog.getCapturedEvents;

      expect(failure._tag).toBe("ExternalReferenceNotFound");
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        provider: "github",
        outcome: "failure",
        failure_category: "not_found",
        result_count: 0,
      });
      expect(JSON.stringify(events)).not.toContain("Confidential");
    }).pipe(
      Effect.provide(
        githubAnalyticsLayer(() =>
          Effect.fail(new ExternalReferenceNotFound({ message: "Confidential provider detail" })),
        ),
      ),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("keeps successful resolution independent of analytics delivery", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      expect(yield* resolveGithubReference).toEqual(GITHUB_WORKFLOW);
    }).pipe(
      Effect.provide(githubAnalyticsLayer(() => Effect.succeed(GITHUB_WORKFLOW))),
      Effect.provideService(CurrentPaid, paidFor("member")),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );
});

const GITHUB_REPOSITORY_SUMMARIES = [
  {
    repositoryId: "11",
    owner: "reintersect",
    name: "reintersect",
    fullName: "reintersect/reintersect",
    defaultBranch: "dev",
    private: true,
  },
];

const GITHUB_ISSUE_TARGET = {
  provider: "github" as const,
  kind: "issue" as const,
  owner: "reintersect",
  repo: "reintersect",
  identifier: "reintersect/reintersect#42",
  url: "https://github.com/reintersect/reintersect/issues/42",
  number: 42,
};

const GITHUB_PULL_REQUEST_TARGET = {
  provider: "github" as const,
  kind: "pull_request" as const,
  owner: "reintersect",
  repo: "reintersect",
  identifier: "reintersect/reintersect#12",
  url: "https://github.com/reintersect/reintersect/pull/12",
  number: 12,
};

const GITHUB_SEARCH_RESULTS = {
  repositories: [
    {
      target: parseGithubReferenceUrl("https://github.com/reintersect/reintersect") as never,
      repository: "reintersect/reintersect",
      title: "reintersect",
      description: null,
      private: true,
      defaultBranch: "dev",
    },
  ],
  issues: [
    {
      target: GITHUB_ISSUE_TARGET,
      repository: "reintersect/reintersect",
      title: "Cap the extraction window",
      state: "open" as const,
      stateReason: null,
      author: "brunostjohn",
      updatedAt: "2026-09-21T00:00:00Z",
      commentCount: 4,
    },
  ],
  pullRequests: [
    {
      target: GITHUB_PULL_REQUEST_TARGET,
      repository: "reintersect/reintersect",
      title: "Fix upload",
      state: "merged" as const,
      draft: false,
      author: "brunostjohn",
      updatedAt: "2026-09-21T00:00:00Z",
    },
  ],
  code: { items: [], unavailable: null },
  truncated: false,
};

interface SearchGithubOptions {
  readonly filter: "all" | "repositories" | "issues" | "pull_requests" | "code";
  readonly query: string;
  readonly seedRepositories?: boolean;
}

const githubSearchLayer = (search: GithubReferences["search"]) =>
  IntegrationsRPCLive.pipe(
    Layer.provideMerge(
      dependencies({ onBegin: noop, integration: null, onRequest: noop, searchGithub: search }),
    ),
  );

const runSearchGithub = ({ filter, query, seedRepositories = true }: SearchGithubOptions) =>
  Effect.gen(function* () {
    if (seedRepositories) yield* writeCodingRepositories("org_1", GITHUB_REPOSITORY_SUMMARIES);

    const handler = yield* IntegrationsRPC.accessHandler("SearchGithub");

    return yield* handler({ query, filter }, Headers.empty);
  });

describe("integrations.searchGithub", () => {
  it.effect("scopes the search to the linked repositories the repositories page reads", () =>
    Effect.gen(function* () {
      const result = yield* runSearchGithub({ filter: "all", query: "window" });

      expect(result.issues).toHaveLength(1);
      expect(result.pullRequests).toHaveLength(1);
      expect(result.issues[0]?.target.kind).toBe("issue");
      expect(result.pullRequests[0]?.target.kind).toBe("pull_request");
      expect(result.repositories[0]?.target.kind).toBe("repository");
    }).pipe(
      Effect.provide(
        githubSearchLayer(({ orgId, memberId, query, filter, repositories }) => {
          expect(orgId).toBe("org_1");
          expect(memberId).toBe("member_1");
          expect(query).toBe("window");
          expect(filter).toBe("all");
          expect(repositories).toEqual(GITHUB_REPOSITORY_SUMMARIES);

          return Effect.succeed(GITHUB_SEARCH_RESULTS);
        }),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("asks each filter for its own scope", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];

      for (const filter of ["repositories", "issues", "pull_requests", "code"] as const) {
        yield* runSearchGithub({ filter, query: "window" }).pipe(
          Effect.provide(
            githubSearchLayer((options) => {
              asked.push(options.filter);

              return Effect.succeed(GITHUB_SEARCH_RESULTS);
            }),
          ),
        );
      }

      expect(asked).toEqual(["repositories", "issues", "pull_requests", "code"]);
    }).pipe(Effect.provideService(CurrentOrgAndMember, orgFor("member"))),
  );

  it.effect("passes an empty repository list when the coding cache is cold", () =>
    runSearchGithub({ filter: "code", query: "window", seedRepositories: false }).pipe(
      Effect.provide(
        githubSearchLayer(({ repositories }) => {
          expect(repositories).toEqual([]);

          return Effect.succeed(GITHUB_SEARCH_RESULTS);
        }),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("carries an unavailable code answer instead of failing", () =>
    Effect.gen(function* () {
      const result = yield* runSearchGithub({ filter: "code", query: "window" });

      expect(result.code).toEqual({ items: [], unavailable: "personal_connection_required" });
    }).pipe(
      Effect.provide(
        githubSearchLayer(() =>
          Effect.succeed({
            ...GITHUB_SEARCH_RESULTS,
            repositories: [],
            issues: [],
            pullRequests: [],
            code: { items: [], unavailable: "personal_connection_required" as const },
          }),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("records the GitHub filter and the total result count", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* runSearchGithub({ filter: "all", query: "Confidential search text" });

      const events = yield* posthog.getCapturedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "external_reference_request_completed",
        properties: {
          provider: "github",
          operation: "search",
          outcome: "success",
          failure_category: "none",
          search_filter: "all",
          result_count: 3,
          duration_ms: 125,
        },
      });
      expect(JSON.stringify(events)).not.toMatch(
        /Confidential|reintersect\/reintersect|github\.com/,
      );
    }).pipe(
      Effect.provide(
        githubSearchLayer(() => TestClock.adjust(125).pipe(Effect.as(GITHUB_SEARCH_RESULTS))),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );

  it.effect("keeps the cooldown error and records it as a bounded failure category", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* runSearchGithub({ filter: "code", query: "window" }).pipe(Effect.flip);
      const events = yield* posthog.getCapturedEvents;

      expect(error._tag).toBe("ExternalReferenceRateLimited");
      expect(events[0]?.properties).toMatchObject({
        provider: "github",
        operation: "search",
        outcome: "failure",
        failure_category: "rate_limited",
        search_filter: "code",
        result_count: 0,
      });
    }).pipe(
      Effect.provide(
        githubSearchLayer(() =>
          Effect.fail(
            new ExternalReferenceRateLimited({ message: "Too many requests", retryAt: 60_000 }),
          ),
        ),
      ),
      Effect.provideService(CurrentOrgAndMember, orgFor("member")),
    ),
  );
});
