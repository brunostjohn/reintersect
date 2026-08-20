import { Effect } from "effect";

export const guarded = <A>(record: () => A, recovery: A) =>
  Effect.try(record).pipe(
    Effect.catchAll((error) =>
      Effect.logDebug("Failed to record MCP analytics", { cause: error }).pipe(Effect.as(recovery)),
    ),
  );
