import { createBuilder, schema } from "@reintersect/database/zero";

export const builder = createBuilder({
  ...schema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
});

export type Builder = typeof builder;
