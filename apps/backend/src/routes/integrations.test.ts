import type { BeginWorkspaceIntegrationOptions } from "@reintersect/effect/services";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { type Context, Effect, Layer } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { IntegrationsRPCLive } from "#routes/integrations";
import { IntegrationsRPC } from "#rpc";

const paidFor = (role: string) =>
  new Paid({
    paid: true,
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

const activeGithubIntegration = {
  id: "integration_1",
  status: "Active",
  githubProviderSpecifics: {
    installationId: "1001",
    accessToken: "ghs_installation_token",
    expiresAt: new Date(0),
  },
  linearProviderSpecifics: null,
};

interface DependencyOptions {
  readonly onBegin: (call: BeginWorkspaceIntegrationOptions) => void;
  readonly integration: unknown;
  readonly onRequest: (url: string) => void;
}

const dependencies = ({ onBegin, integration, onRequest }: DependencyOptions) =>
  Layer.mergeAll(
    Layer.succeed(WorkspaceIntegrations, {
      begin: (call: BeginWorkspaceIntegrationOptions) => {
        onBegin(call);

        return Effect.succeed({ authorizeUrl: "https://github.com/apps/test/installations/new" });
      },
      ensureFreshForOrg: () => Effect.succeed([]),
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
    AnalyticsTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: { findUnique: () => Effect.succeed(integration) },
    } as never),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
        onRequest(request.url);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                total_count: GITHUB_INSTALLATION_REPOSITORIES.length,
                repositories: GITHUB_INSTALLATION_REPOSITORIES,
              }),
              { headers: { "content-type": "application/json" } },
            ),
          ),
        );
      }),
    ),
  );

const noop = () => {};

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
        Layer.provide(dependencies({ onBegin, integration: null, onRequest: noop })),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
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
          dependencies({ onBegin: noop, integration: activeGithubIntegration, onRequest }),
        ),
      ),
    ),
    Effect.provideService(CurrentPaid, paidFor(role)),
  );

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
