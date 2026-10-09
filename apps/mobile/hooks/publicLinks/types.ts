import type { QueryResultType } from "@reintersect/database/zero";
import type { PublicLinkKind } from "@reintersect/effect/publicLinks";
import type { queries } from "@reintersect/zero";

type ChatWithPublicLink = NonNullable<QueryResultType<typeof queries.publicLinks.forChat>>;

export type PublicLinkRow =
  | NonNullable<QueryResultType<typeof queries.publicLinks.forSource>>
  | NonNullable<ChatWithPublicLink["publicLink"]>;

export interface PublicLinkTarget {
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
}
