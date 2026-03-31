import type { clientMutators } from "@/mutations/client";
import { definePermissions } from "@reintersect/database/zero";
import { schema } from "@/zero/schema";

export { schema };

type SessionContext = {
  memberId: string;
  orgId: string;
  userId: string;
};

declare module "@reintersect/database/zero" {
  interface DefaultTypes {
    schema: Schema;
    context: SessionContext;
  }
}

export { builder } from "@/zero/builder";

export const permissions = definePermissions(schema, () => ({}));

export type Schema = typeof schema;

export type Mutators = typeof clientMutators;

export type { ClientMutatorsUntouched } from "@/mutations/client";
export type { SessionContext };
export { clientMutators as mutators } from "@/mutations/client";
export { queries } from "@/queries";
