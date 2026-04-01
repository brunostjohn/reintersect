import { schema as genSchema, type ZeroSchema } from "@reintersect/database/zero";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;
