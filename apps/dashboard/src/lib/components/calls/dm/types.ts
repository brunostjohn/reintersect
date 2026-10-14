import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type DmCall = NonNullable<QueryResultType<typeof queries.calls.byId>>;

export interface DmCallPartnerUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface DmCallPartner {
  readonly memberId: string;
  readonly name: string;
  readonly user: DmCallPartnerUser | null;
}
