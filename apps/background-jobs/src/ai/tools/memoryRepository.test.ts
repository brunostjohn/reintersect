import { describe, expect, it } from "@effect/vitest";
import { MemoryRepositoryAccess, RepositoryAccessUnavailable } from "@reintersect/agent-memory";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { resolveRepositoryArgument } from "./memoryRepository";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const withAccess = (
  repositoryIdByFullName: MemoryRepositoryAccess["Type"]["repositoryIdByFullName"],
) =>
  Layer.mergeAll(
    Layer.succeed(CurrentUser, USER),
    Layer.succeed(MemoryRepositoryAccess, {
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
      repositoryIdByFullName,
    }),
  );

describe("resolveRepositoryArgument", () => {
  it.effect("resolves an owner/name through the workspace's installation", () =>
    Effect.gen(function* () {
      const lookup = vi.fn(() => Effect.succeed(Option.some("904812")));

      const resolved = yield* resolveRepositoryArgument({
        repository: "Reintersect/Reintersect",
      }).pipe(Effect.provide(withAccess(lookup)));

      expect(resolved).toBe("904812");
      expect(lookup).toHaveBeenCalledWith({ fullName: "Reintersect/Reintersect", orgId: "org-1" });
    }),
  );

  it.effect("falls back to the explicit id when the name is unknown", () =>
    Effect.gen(function* () {
      const lookup = vi.fn(() => Effect.succeedNone);

      const resolved = yield* resolveRepositoryArgument({
        repository: "someone/else",
        repositoryId: "551100",
      }).pipe(Effect.provide(withAccess(lookup)));

      expect(resolved).toBe("551100");
    }),
  );

  it.effect("keeps the explicit id when repository name lookup is unavailable", () =>
    Effect.gen(function* () {
      const lookup = vi.fn(() =>
        Effect.fail(
          new RepositoryAccessUnavailable({ message: "Repository access is unavailable." }),
        ),
      );

      const resolved = yield* resolveRepositoryArgument({
        repository: "someone/else",
        repositoryId: "551100",
      }).pipe(Effect.provide(withAccess(lookup)));

      expect(resolved).toBe("551100");
    }),
  );

  it.effect("returns the explicit id untouched when no name was given", () =>
    Effect.gen(function* () {
      const lookup = vi.fn(() => Effect.succeedNone);

      const resolved = yield* resolveRepositoryArgument({ repositoryId: "551100" }).pipe(
        Effect.provide(withAccess(lookup)),
      );

      expect(resolved).toBe("551100");
      expect(lookup).not.toHaveBeenCalled();
    }),
  );
});
