import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ReactionActorUser } from "$lib/components/reactions/reactionActors";

export type ThisCircle = NonNullable<QueryResultType<typeof queries.circles.thisCircle>>;

export type CircleCardAction = "open" | "join";

export type CircleAboutPlacement = "side" | "drawer";

export interface CircleCardCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly description: string | null;
  readonly image: string | null;
  readonly visibility: ThisCircle["visibility"];
}

export interface CircleMember {
  readonly id: string;
  readonly memberId: string;
  readonly name: string;
  readonly user: ReactionActorUser | null;
}

export interface CircleMembership {
  readonly joinedAt?: number | null;
}

export interface CircleMemberCount {
  readonly count: number;
  readonly capped: boolean;
}
