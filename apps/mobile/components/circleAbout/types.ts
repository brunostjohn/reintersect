import type { AvatarUser } from "@/components/AvatarWrapper";
import type { CircleMember, ThisCircle } from "@/components/circleCard/types";

export type AboutThisCircle = ThisCircle;

export type CircleAboutSource = "header" | "hover_card" | "url";

export interface CircleAboutRequest {
  readonly slug: string;
  readonly from?: CircleAboutSource;
}

export interface CircleBookmarksRequest {
  readonly slug: string;
  readonly teamId: string;
}

export interface AboutMember extends CircleMember {
  readonly user: AvatarUser | null;
}

export interface AboutMemberCount {
  readonly count: number;
  readonly capped: boolean;
}
