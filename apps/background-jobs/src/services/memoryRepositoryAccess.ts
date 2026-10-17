import type {
  AccessibleRepositoryIdsOptions,
  RepositoryIdByFullNameOptions,
} from "@reintersect/agent-memory";
import { KeyValueStore } from "@effect/platform";
import { MemoryRepositoryAccess, RepositoryAccessUnavailable } from "@reintersect/agent-memory";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Layer, Option } from "effect";
import { GithubCoding } from "#services/githubCoding";

const NO_REPOSITORIES = { verified: new Set<string>(), degraded: false };
const DEGRADED = { verified: new Set<string>(), degraded: true };

export const MemoryRepositoryAccessLive = Layer.effect(
  MemoryRepositoryAccess,
  Effect.gen(function* () {
    const github = yield* GithubCoding;
    const keyValueStore = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const installedRepositories = (orgId: string) =>
      github
        .listRepositoriesCached(orgId)
        .pipe(
          Effect.provideService(KeyValueStore.KeyValueStore, keyValueStore),
          Effect.provideService(RedisClientService, redis),
        );

    const accessibleRepositoryIds = Effect.fn("memoryRepositoryAccess.accessibleRepositoryIds")(
      function* ({ orgId, repositoryIds }: AccessibleRepositoryIdsOptions) {
        if (repositoryIds.length === 0) return NO_REPOSITORIES;

        return yield* installedRepositories(orgId).pipe(
          Effect.map((repositories) => {
            const installed = new Set(repositories.map(({ repositoryId }) => repositoryId));

            return {
              verified: new Set(repositoryIds.filter((id) => installed.has(id))),
              degraded: false,
            };
          }),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not verify repository memory access", { cause, orgId }).pipe(
              Effect.as(DEGRADED),
            ),
          ),
        );
      },
    );

    const repositoryIdByFullName = Effect.fn("memoryRepositoryAccess.repositoryIdByFullName")(
      function* ({ fullName, orgId }: RepositoryIdByFullNameOptions) {
        const wanted = fullName.trim().toLowerCase();

        return yield* installedRepositories(orgId).pipe(
          Effect.map((repositories) =>
            Array.findFirst(
              repositories,
              (repository) => repository.fullName.toLowerCase() === wanted,
            ).pipe(Option.map(({ repositoryId }) => repositoryId)),
          ),
          Effect.catchAll(() =>
            Effect.logWarning("Could not resolve a repository name for agent memory", {
              orgId,
            }).pipe(
              Effect.andThen(
                Effect.fail(
                  new RepositoryAccessUnavailable({
                    message: "Repository access is unavailable.",
                  }),
                ),
              ),
            ),
          ),
        );
      },
    );

    return { accessibleRepositoryIds, repositoryIdByFullName };
  }),
);
