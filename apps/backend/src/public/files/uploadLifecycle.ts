import { Effect, Exit } from "effect";

interface PendingFileUploadOptions<
  A,
  E,
  R,
  AcquireError,
  AcquireRequirements,
  CleanupRequirements,
> {
  readonly acquire: Effect.Effect<unknown, AcquireError, AcquireRequirements>;
  readonly markFailed: Effect.Effect<unknown, never, CleanupRequirements>;
  readonly use: Effect.Effect<A, E, R>;
}

export const withPendingFileUpload = Effect.fn("reintersectApi.files.withPendingFileUpload")(
  <A, E, R, AcquireError, AcquireRequirements, CleanupRequirements>({
    acquire,
    markFailed,
    use,
  }: PendingFileUploadOptions<A, E, R, AcquireError, AcquireRequirements, CleanupRequirements>) =>
    Effect.acquireUseRelease(
      acquire,
      () => use,
      (_, exit) => (Exit.isFailure(exit) ? markFailed : Effect.void),
    ),
);
