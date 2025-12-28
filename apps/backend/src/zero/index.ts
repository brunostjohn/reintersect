import { schema as genSchema } from "@reintersect/database/zero";
import { Schema as ZeroSchema, createBuilder, definePermissions } from "@rocicorp/zero";
import { clientMutators } from "./mutations";
import type { SessionContext } from "../routes/zero";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;

declare module "@rocicorp/zero" {
  interface DefaultTypes {
    schema: Schema;
    context: SessionContext;
  }
}

export const builder = createBuilder(schema);
export const permissions = definePermissions(schema, () => ({}));

export type Schema = typeof schema;

export type Mutators = typeof clientMutators;

export { type SessionContext };

export type { ClientMutatorsUntouched, ServerMutatorsUntouched } from "./mutations";

export { queries } from "./queries";
export { clientMutators as mutators } from "./mutations";
