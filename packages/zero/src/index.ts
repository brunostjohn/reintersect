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
 * The augmentation targets `@reintersect/database/zero` (a source barrel
 * re-exporting `@rocicorp/zero`) rather than `@rocicorp/zero` directly:
 * pnpm materialises peer-variant instances of `@rocicorp/zero`, and the
 * database package's instance is the one every consumer's types flow
 * through. Augmenting through the re-export merges into that instance.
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
export {
  clientMutators as mutators,
  TEAM_DESCRIPTION_MAX_LENGTH,
} from "#mutations/index";
export {
  CIRCLE_FEED_PAGE_SIZE,
  CONVERSATION_EVENTS_PAGE_SIZE,
  DM_MESSAGES_PAGE_SIZE,
  getCircleFeedCursorPageQuery,
  getCircleFeedPageQuery,
  getConversationEventCursorPageQuery,
  getConversationEventPageQuery,
  getDmMessageCursorsPageQuery,
  getDmMessagesPageQuery,
  getInitialCircleFeedCursorQuery,
  getInitialCircleFeedQuery,
  getInitialConversationEventCursorQuery,
  getInitialConversationEventPageQuery,
  getInitialDmMessageCursorsQuery,
  getInitialDmMessagesQuery,
  queries,
} from "#queries/index";
