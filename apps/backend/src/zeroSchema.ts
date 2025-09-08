import { schema as genSchema } from "@reintersect/database/zero";
import {
  CustomMutatorDefs,
  Schema as ZeroSchema,
  createBuilder,
  definePermissions,
} from "@rocicorp/zero";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;

export const queries = [];

export const permissions = definePermissions(schema, () => ({}));

export const builder = createBuilder(schema);

export const createMutators = () => ({}) as const satisfies CustomMutatorDefs;

export const createServerMutators = () => ({}) as const satisfies CustomMutatorDefs;

export type Schema = typeof schema;

export type Mutators = ReturnType<typeof createMutators>;
