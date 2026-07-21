import { Effect, Schema } from "effect";

export class RedisFixtureCommandError extends Schema.TaggedError<RedisFixtureCommandError>(
  "RedisFixtureCommandError",
)("RedisFixtureCommandError", {
  command: Schema.String,
  message: Schema.String,
}) {}

const commandMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The Redis fixture command failed.";

export const redisFixtureCommandError = (command: string, error: unknown) =>
  new RedisFixtureCommandError({ command, message: commandMessage(error) });

export const runRedisAdapterCommand = <A>(command: string, evaluate: () => A): Promise<A> =>
  Effect.try({
    try: evaluate,
    catch: (error) => redisFixtureCommandError(command, error),
  }).pipe(Effect.runPromise);
