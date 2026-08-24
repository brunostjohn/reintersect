import { Config, Effect, Schema } from "effect";

const shouldSkipEnvValidation =
  Effect.runSync(Config.boolean("DEV_NOVALIDATE_ENV").pipe(Config.withDefault(false))) ||
  Effect.runSync(Config.boolean("VITEST").pipe(Config.withDefault(false)));

export const createValidatedEnv = <F extends Schema.Struct.Fields>(schema: Schema.Struct<F>) => {
  if (shouldSkipEnvValidation) {
    return process.env as unknown as Schema.Schema.Encoded<F>;
  }

  // @ts-expect-error - this is somewhat fine and i dont have the time to fix it right now
  return Schema.decodeSync(schema)(process.env);
};
