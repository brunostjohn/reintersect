import { schema as genSchema } from "@reintersect/database/zero";
import { Schema as ZeroSchema, createBuilder, definePermissions } from "@rocicorp/zero";
import { clientMutators } from "@/mutations";

export const schema = {
  ...genSchema,
  enableLegacyQueries: false,
  enableLegacyMutators: false,
} as const satisfies ZeroSchema;

type SessionContext = {
  memberId: string;
  orgId: string;
  userId: string;
};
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

export type { ClientMutatorsUntouched } from "@/mutations";

export { queries } from "@/queries";
export { clientMutators as mutators } from "@/mutations";
