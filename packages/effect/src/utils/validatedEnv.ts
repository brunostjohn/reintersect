import { Schema } from "effect";

export const createValidatedEnv = <F extends Schema.Struct.Fields>(schema: Schema.Struct<F>) => {
  if (process.env.DEV_NOVALIDATE_ENV || process.env.VITEST) {
    return process.env as unknown as Schema.Schema.Encoded<F>;
  }

  // @ts-expect-error - this is somewhat fine and i dont have the time to fix it right now
  return Schema.decodeSync(schema)(process.env);
};
