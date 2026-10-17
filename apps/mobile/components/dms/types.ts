import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type DmConversation = QueryResultType<typeof queries.people.conversation>;

export type DmMessage = QueryResultType<typeof queries.people.messagesPaginated>[number];

export type DmPerson = NonNullable<QueryResultType<typeof queries.people.person>>;

export interface DmCursor {
  readonly id: string;
  readonly createdAt: number;
}
