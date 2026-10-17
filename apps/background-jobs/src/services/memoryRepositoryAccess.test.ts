import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { MemoryRepositoryAccess, RepositoryAccessUnavailable } from "@reintersect/agent-memory";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { MemoryRepositoryAccessLive } from "./memoryRepositoryAccess";

const REPOSITORY = {
  repositoryId: "904812",
  owner: "reintersect",
  name: "reintersect",
  fullName: "reintersect/reintersect",
  defaultBranch: "dev",
  private: true,
};

const makeLayer = (listRepositoriesCached: () => Effect.Effect<unknown, unknown>) =>
  MemoryRepositoryAccessLive.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(GithubCoding, { listRepositoriesCached } as never),
        KeyValueStore.layerMemory,
        Layer.succeed(RedisClientService, {} as never),
      ),
    ),
  );

const lookup = Effect.gen(function* () {
  const access = yield* MemoryRepositoryAccess;

  return yield* access.repositoryIdByFullName({
    fullName: "reintersect/reintersect",
    orgId: "org-1",
  });
});

describe("MemoryRepositoryAccessLive.repositoryIdByFullName", () => {
  it.effect("resolves an installed repository by its full name", () =>
    Effect.gen(function* () {
      const result = yield* lookup.pipe(
        Effect.provide(makeLayer(() => Effect.succeed([REPOSITORY]))),
      );

      expect(result).toEqual(Option.some(REPOSITORY.repositoryId));
    }),
  );

  it.effect("returns none for a repository that is not installed", () =>
    Effect.gen(function* () {
      const result = yield* lookup.pipe(Effect.provide(makeLayer(() => Effect.succeed([]))));

      expect(Option.isNone(result)).toBe(true);
    }),
  );

  it.effect("reports a typed access failure instead of treating it as an unknown repository", () =>
    Effect.gen(function* () {
      const result = yield* Effect.either(
        lookup.pipe(
          Effect.provide(
            makeLayer(() =>
              Effect.fail(
                new CodingGithubUnavailableError({
                  message: "GitHub unavailable",
                  operation: "list repositories",
                }),
              ),
            ),
          ),
        ),
      );

      expect(result._tag).toBe("Left");
      if (result._tag === "Left") {
        expect(result.left).toBeInstanceOf(RepositoryAccessUnavailable);
        expect(result.left._tag).toBe("RepositoryAccessUnavailable");
      }
    }),
  );

  it.effect("does not convert defects into typed access failures", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        lookup.pipe(Effect.provide(makeLayer(() => Effect.die("unexpected defect")))),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Option.isNone(Cause.failureOption(exit.cause))).toBe(true);
      }
    }),
  );
});
