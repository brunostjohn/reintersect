import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ThisCircle = NonNullable<QueryResultType<typeof queries.circles.thisCircle>>;

export type CircleCardAction = "open" | "join";

export interface CircleCardCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly description: string | null;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly visibility: ThisCircle["visibility"];
}

export interface CircleMember {
  readonly id: string;
  readonly memberId: string;
  readonly name: string;
}

export interface CircleMembership {
  readonly joinedAt?: number | null;
}

export interface CircleMemberCount {
  readonly count: number;
  readonly capped: boolean;
}

export interface CircleCardRequest {
  readonly slug: string;
}
