import type { clientMutators } from "#mutations/index";
import { definePermissions } from "@reintersect/database/zero";
import { schema } from "#schema";

export { schema };

export type SessionContext = {
  memberId: string;
  orgId: string;
  userId: string;
};

/**
 * Pins Zero's `DefaultTypes` to the app schema and session context so
 * `DefaultSchema` / `DefaultContext` resolve concretely for every consumer.
 *
 * This must target `@reintersect/database/zero` (not `@rocicorp/zero`): the
 * database package bundles its d.ts, inlining a copy of `DefaultTypes`, and
 * that copy is the one consumers resolve.
 *
 * Note: tsgo mis-handles this augmentation (~50 false implicit-any errors);
 * packages that include it must typecheck with `tsc` / `svelte-check`.
 */
declare module "@reintersect/database/zero" {
  interface DefaultTypes {
    schema: Schema;
    context: SessionContext;
  }
}

export { builder } from "#builder";

export const permissions = definePermissions(schema, () => ({}));

export type Schema = typeof schema;

export type Mutators = typeof clientMutators;

export type { ClientMutatorsUntouched } from "#mutations/index";
export { clientMutators as mutators } from "#mutations/index";
export {
  getInitialPostReplyPageQuery,
  getPostReplyPageQuery,
  POST_REPLIES_INITIAL_PAGE_SIZE,
  queries,
} from "#queries/index";
