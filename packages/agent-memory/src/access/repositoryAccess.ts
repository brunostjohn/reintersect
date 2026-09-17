import { Context, Effect, Layer } from "effect";

export interface AccessibleRepositoryIdsOptions {
  readonly orgId: string;
  readonly repositoryIds: ReadonlyArray<string>;
}

export interface AccessibleRepositoryIds {
  readonly verified: ReadonlySet<string>;
  readonly degraded: boolean;
}

export class MemoryRepositoryAccess extends Context.Tag(
  "@reintersect/agent-memory/MemoryRepositoryAccess",
)<
  MemoryRepositoryAccess,
  {
    readonly accessibleRepositoryIds: (
      options: AccessibleRepositoryIdsOptions,
    ) => Effect.Effect<AccessibleRepositoryIds>;
  }
>() {}

export const MemoryRepositoryAccessAllowAll = Layer.succeed(MemoryRepositoryAccess, {
  accessibleRepositoryIds: ({ repositoryIds }) =>
    Effect.succeed({ verified: new Set(repositoryIds), degraded: false }),
});

export const MemoryRepositoryAccessDegraded = Layer.succeed(MemoryRepositoryAccess, {
  accessibleRepositoryIds: () => Effect.succeed({ verified: new Set<string>(), degraded: true }),
});
