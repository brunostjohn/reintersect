import type { QueryResultType } from "@reintersect/database/zero";
import type { PublicLinkKind } from "@reintersect/effect/publicLinks";
import type { queries } from "@reintersect/zero";

export type PublicLinkRow = NonNullable<QueryResultType<typeof queries.publicLinks.forSource>>;

export interface PublicLinkTarget {
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
}
