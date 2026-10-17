import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClient, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  AppSecretsEncryption,
  RedisClientService,
  readCodingRepositories,
  WorkspaceIntegrations,
  writeCodingRepositories,
} from "@reintersect/effect/services";
import { Context, Effect, Option } from "effect";
import { assertBranchWritable } from "./githubCodingBranches";
import { pushCredential, readCredential, revokeCredential } from "./githubCodingCredentials";
import {
  accessRepository,
  agentIdentity,
  installation,
  sandboxCredential,
} from "./githubCodingInstallation";
import {
  closePullRequest,
  markPullRequestReady,
  readPullRequest,
  submitDraftPullRequest,
} from "./githubCodingPullRequestOperations";
import {
  handedBranch,
  initialPushTarget,
  inspectDefaultBranch,
  publishBranch,
  pushTarget,
  selectConfigurationBranch,
} from "./githubCodingPush";
import { listAccessibleRepositories } from "./githubCodingRepositoryList";

const listRepositories = Effect.fn("githubCoding.listRepositories")(function* (orgId: string) {
  const client = yield* HttpClient.HttpClient;

  const { accessToken } = yield* installation(orgId);
  const repositories = yield* listAccessibleRepositories({ accessToken, client });

  yield* writeCodingRepositories(orgId, repositories);

  return repositories;
});

const cachedRepositories = Effect.fn("githubCoding.cachedRepositories")(function* (orgId: string) {
  return yield* readCodingRepositories(orgId).pipe(
    Effect.tapError((error) =>
      Effect.logWarning("Failed to read cached coding repositories", error),
    ),
    Effect.orElseSucceed(() => Option.none<readonly RepositorySummary[]>()),
  );
});

const listRepositoriesCached = Effect.fn("githubCoding.listRepositoriesCached")(function* (
  orgId: string,
) {
  const cached = yield* cachedRepositories(orgId);

  return yield* Option.match(cached, {
    onNone: () => listRepositories(orgId),
    onSome: Effect.succeed,
  });
});

export class GithubCoding extends Effect.Service<GithubCoding>()(
  "@reintersect/background-jobs/GithubCoding",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const integrations = yield* WorkspaceIntegrations;
      const client = yield* HttpClient.HttpClient;
      const analytics = yield* AnalyticsService;
      const keyValueStore = yield* KeyValueStore.KeyValueStore;
      const redis = yield* RedisClientService;
      const secrets = yield* AppSecretsEncryption;

      const services = Context.make(PrismaService, db).pipe(
        Context.add(WorkspaceIntegrations, integrations),
        Context.add(HttpClient.HttpClient, client),
        Context.add(AnalyticsService, analytics),
        Context.add(KeyValueStore.KeyValueStore, keyValueStore),
        Context.add(RedisClientService, redis),
        Context.add(AppSecretsEncryption, secrets),
      );
      const withServices = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        Effect.provide(effect, services);

      return {
        cachedRepositories: (orgId: string) => withServices(cachedRepositories(orgId)),
        listRepositories: (orgId: string) => withServices(listRepositories(orgId)),
        listRepositoriesCached: (orgId: string) => withServices(listRepositoriesCached(orgId)),
        accessRepository: (options: Parameters<typeof accessRepository>[0]) =>
          withServices(accessRepository(options)),
        assertBranchWritable,
        inspectDefaultBranch: (options: Parameters<typeof inspectDefaultBranch>[0]) =>
          withServices(inspectDefaultBranch(options)),
        selectConfigurationBranch: (options: Parameters<typeof selectConfigurationBranch>[0]) =>
          withServices(selectConfigurationBranch(options)),
        publishBranch: (options: Parameters<typeof publishBranch>[0]) =>
          withServices(publishBranch(options)),
        pushTarget: (options: Parameters<typeof pushTarget>[0]) =>
          withServices(pushTarget(options)),
        initialPushTarget: (options: Parameters<typeof initialPushTarget>[0]) =>
          withServices(initialPushTarget(options)),
        handedBranch: (options: Parameters<typeof handedBranch>[0]) =>
          withServices(handedBranch(options)),
        markPullRequestReady: (options: Parameters<typeof markPullRequestReady>[0]) =>
          withServices(markPullRequestReady(options)),
        closePullRequest: (options: Parameters<typeof closePullRequest>[0]) =>
          withServices(closePullRequest(options)),
        pushCredential: (options: Parameters<typeof pushCredential>[0]) =>
          withServices(pushCredential(options)),
        readCredential: (options: Parameters<typeof readCredential>[0]) =>
          withServices(readCredential(options)),
        revokeCredential: (token: Parameters<typeof revokeCredential>[0]) =>
          withServices(revokeCredential(token)),
        readPullRequest: (options: Parameters<typeof readPullRequest>[0]) =>
          withServices(readPullRequest(options)),
        submitDraftPullRequest: (options: Parameters<typeof submitDraftPullRequest>[0]) =>
          withServices(submitDraftPullRequest(options)),
        agentIdentity: (orgId: string) => withServices(agentIdentity(orgId)),
        sandboxCredential: (options: Parameters<typeof sandboxCredential>[0]) =>
          withServices(sandboxCredential(options)),
      };
    }),
  },
) {}
