import { Context, Effect, Layer, type Option, Schema } from "effect";

export interface AccessibleRepositoryIdsOptions {
  readonly orgId: string;
  readonly repositoryIds: ReadonlyArray<string>;
}

export interface AccessibleRepositoryIds {
  readonly verified: ReadonlySet<string>;
  readonly degraded: boolean;
}

export interface RepositoryIdByFullNameOptions {
  readonly orgId: string;
  readonly fullName: string;
}

export class RepositoryAccessUnavailable extends Schema.TaggedError<RepositoryAccessUnavailable>()(
  "RepositoryAccessUnavailable",
  { message: Schema.String },
) {}

export class MemoryRepositoryAccess extends Context.Tag(
  "@reintersect/agent-memory/MemoryRepositoryAccess",
)<
  MemoryRepositoryAccess,
  {
    readonly accessibleRepositoryIds: (
      options: AccessibleRepositoryIdsOptions,
    ) => Effect.Effect<AccessibleRepositoryIds>;
    readonly repositoryIdByFullName: (
      options: RepositoryIdByFullNameOptions,
    ) => Effect.Effect<Option.Option<string>, RepositoryAccessUnavailable>;
  }
>() {}

export const MemoryRepositoryAccessAllowAll = Layer.succeed(MemoryRepositoryAccess, {
  accessibleRepositoryIds: ({ repositoryIds }) =>
    Effect.succeed({ verified: new Set(repositoryIds), degraded: false }),
  repositoryIdByFullName: () => Effect.succeedNone,
});

export const MemoryRepositoryAccessDegraded = Layer.succeed(MemoryRepositoryAccess, {
  accessibleRepositoryIds: () => Effect.succeed({ verified: new Set<string>(), degraded: true }),
  repositoryIdByFullName: () =>
    Effect.fail(new RepositoryAccessUnavailable({ message: "Repository access is unavailable." })),
});
