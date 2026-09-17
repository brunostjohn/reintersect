import type { AccessibleRepositoryIdsOptions } from "@reintersect/agent-memory";
import { KeyValueStore } from "@effect/platform";
import { MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { GithubCoding } from "#services/githubCoding";

const NO_REPOSITORIES = { verified: new Set<string>(), degraded: false };
const DEGRADED = { verified: new Set<string>(), degraded: true };

export const MemoryRepositoryAccessLive = Layer.effect(
  MemoryRepositoryAccess,
  Effect.gen(function* () {
    const github = yield* GithubCoding;
    const keyValueStore = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const accessibleRepositoryIds = Effect.fn("memoryRepositoryAccess.accessibleRepositoryIds")(
      function* ({ orgId, repositoryIds }: AccessibleRepositoryIdsOptions) {
        if (repositoryIds.length === 0) return NO_REPOSITORIES;

        return yield* github.listRepositoriesCached(orgId).pipe(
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
          Effect.provideService(KeyValueStore.KeyValueStore, keyValueStore),
          Effect.provideService(RedisClientService, redis),
        );
      },
    );

    return { accessibleRepositoryIds };
  }),
);
