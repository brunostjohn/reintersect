import { Headers, HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { GithubCoding } from "@reintersect/background-jobs";
import { FABIA_MEMBER_ID } from "@reintersect/database";
import { AppRuntime, AppRuntimeLogs } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { recordingCloudflare } from "#apps/runtime/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { AppGithubRepositoryNotFoundError, AppGithubUnavailableError } from "./errors";
import { AppsRPCLive } from "./handlers";
import { AppsRPC } from "./rpc";
import { actingAs, MEMBER, OWNER, RegistryTestLayer, seedRegistryApp } from "./testFixtures";

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const repository = (owner: string, name: string, repositoryId: string) => ({
  repositoryId,
  owner,
  name,
  fullName: `${owner}/${name}`,
  defaultBranch: "main",
  private: name !== "site",
});

const CACHED = [repository("acme", "site", "2"), repository("Acme", "deploys", "1")];

const FRESH = [...CACHED, repository("acme", "billing", "3")];

const notConnected = { _tag: "CodingGithubUnavailableError", code: "GITHUB_NOT_CONNECTED" };

const unavailable = { _tag: "CodingGithubUnavailableError", rejection: "unavailable" };

interface GithubStub {
  readonly listing?: "connected" | "disconnected" | "unavailable";
  readonly environments?: number;
  readonly branches?: number;
}

const githubLayer = ({ listing = "connected", environments = 200, branches = 200 }: GithubStub) =>
  Layer.merge(
    Layer.succeed(GithubCoding, {
      listRepositoriesCached: () =>
        listing === "connected"
          ? Effect.succeed(CACHED)
          : Effect.fail(listing === "disconnected" ? notConnected : unavailable),
      listRepositories: () => Effect.succeed(FRESH),
      accessRepository: ({ repositoryId }: { readonly repositoryId: string }) =>
        repositoryId === "2"
          ? Effect.fail({ _tag: "CodingRepositoryNotFoundError", repositoryId })
          : Effect.succeed({
              repository: repository("Acme", "deploys", "1"),
              accessToken: "ghs_installation",
              installationId: "77",
            }),
    } as never),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            request.url.includes("/environments")
              ? Response.json(
                  { environments: [{ name: "production" }, { name: "staging" }] },
                  { status: environments },
                )
              : Response.json([{ name: "main" }, { name: "release/2.0" }], { status: branches }),
          ),
        ),
      ),
    ),
  );

const testLayer = (stub: GithubStub = {}) =>
  Layer.mergeAll(
    AppRuntime.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(recordingCloudflare([]), AppSecretsEncryptionTestLayer)),
      Layer.provideMerge(RegistryTestLayer),
    ),
    S3TestLayer,
    Layer.succeed(
      AppRuntimeLogs,
      AppRuntimeLogs.make({ append: () => Effect.void, read: () => Effect.succeed([]) }),
    ),
    githubLayer(stub),
  );

const listRepositories = AppsRPC.accessHandler("ListAppGithubRepositories").pipe(
  Effect.provide(AppsRPCLive),
);
const listScopes = AppsRPC.accessHandler("ListAppGithubTrustScopes").pipe(
  Effect.provide(AppsRPCLive),
);

const GITHUB_APP_SLUG = ConfigProvider.fromMap(new Map([["GITHUB_APP_SLUG", "reintersect-dev"]]));

describe("AppsRPC GitHub repository picker", () => {
  it.effect("lists the workspace's repositories by name, reading GitHub again on refresh", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listRepositories.pipe(Effect.provide(actingAs(OWNER)));

      const cached = yield* list({ appId: app.id }, Headers.empty).pipe(
        Effect.withConfigProvider(GITHUB_APP_SLUG),
      );
      const refreshed = yield* list({ appId: app.id, refresh: true }, Headers.empty);

      expect(cached).toStrictEqual({
        _tag: "Connected",
        accessUrl: "https://github.com/apps/reintersect-dev/installations/new",
        repositories: [
          {
            ...repository("Acme", "deploys", "1"),
            ownerAvatarUrl: "https://avatars.githubusercontent.com/Acme?s=64",
          },
          {
            ...repository("acme", "site", "2"),
            ownerAvatarUrl: "https://avatars.githubusercontent.com/acme?s=64",
          },
        ],
      });
      expect(refreshed).toMatchObject({ _tag: "Connected" });
      expect(refreshed._tag === "Connected" && refreshed.repositories).toMatchObject([
        { fullName: "acme/billing" },
        { fullName: "Acme/deploys" },
        { fullName: "acme/site" },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("reports a disconnected workspace and whether the caller can connect it", () =>
    Effect.gen(function* () {
      const ownersApp = yield* seedRegistryApp();
      const membersApp = yield* seedRegistryApp({
        slug: "member-app",
        ownerMemberId: FABIA_MEMBER_ID,
      });
      const asOwner = yield* listRepositories.pipe(Effect.provide(actingAs(OWNER)));
      const asMember = yield* listRepositories.pipe(Effect.provide(actingAs(MEMBER)));

      const owner = yield* asOwner({ appId: ownersApp.id }, Headers.empty);
      const member = yield* asMember({ appId: membersApp.id }, Headers.empty);
      const outsider = yield* Effect.exit(asMember({ appId: ownersApp.id }, Headers.empty));

      expect(owner).toStrictEqual({ _tag: "NotConnected", canConnect: true });
      expect(member).toStrictEqual({ _tag: "NotConnected", canConnect: false });
      expect(outsider).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer({ listing: "disconnected" }))),
  );

  it.effect("fails as unavailable when GitHub cannot list the repositories", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listRepositories.pipe(Effect.provide(actingAs(OWNER)));

      const listed = yield* Effect.exit(list({ appId: app.id }, Headers.empty));

      expect(listed).toStrictEqual(Exit.fail(new AppGithubUnavailableError()));
    }).pipe(Effect.provide(testLayer({ listing: "unavailable" }))),
  );
});

describe("AppsRPC GitHub trust scopes", () => {
  it.effect("lists branches and environments for a repository the workspace can reach", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listScopes.pipe(Effect.provide(actingAs(OWNER)));

      const scopes = yield* list({ appId: app.id, repository: "acme/deploys" }, Headers.empty);
      const missing = yield* Effect.exit(
        list({ appId: app.id, repository: "acme/elsewhere" }, Headers.empty),
      );
      const revoked = yield* Effect.exit(
        list({ appId: app.id, repository: "acme/site" }, Headers.empty),
      );

      expect(scopes).toStrictEqual({
        defaultBranch: "main",
        branches: ["main", "release/2.0"],
        environments: ["production", "staging"],
      });
      expect(missing).toStrictEqual(
        Exit.fail(new AppGithubRepositoryNotFoundError({ repository: "acme/elsewhere" })),
      );
      expect(revoked).toStrictEqual(
        Exit.fail(new AppGithubRepositoryNotFoundError({ repository: "acme/site" })),
      );
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("leaves environments empty when GitHub withholds them", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listScopes.pipe(Effect.provide(actingAs(OWNER)));

      const scopes = yield* list({ appId: app.id, repository: "acme/deploys" }, Headers.empty);

      expect(scopes.environments).toStrictEqual([]);
      expect(scopes.branches).toStrictEqual(["main", "release/2.0"]);
    }).pipe(Effect.provide(testLayer({ environments: 403 }))),
  );

  it.effect("fails as unavailable when GitHub cannot list the branches", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listScopes.pipe(Effect.provide(actingAs(OWNER)));

      const failure = yield* Effect.flip(
        list({ appId: app.id, repository: "acme/deploys" }, Headers.empty),
      );

      expect(failure).toStrictEqual(new AppGithubUnavailableError());
    }).pipe(Effect.provide(testLayer({ branches: 502 }))),
  );
});
