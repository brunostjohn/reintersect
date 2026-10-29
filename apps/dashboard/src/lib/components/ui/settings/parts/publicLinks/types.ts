import type { PublicLinkKind } from "@reintersect/effect/publicLinks";
import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";

export interface PublicLinkTeamRow {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export interface PublicLinkCreatorRow {
  readonly id: string;
  readonly user?: {
    readonly name: string;
    readonly firstName?: string | null;
    readonly lastName?: string | null;
    readonly image?: string | null;
    readonly imageTransformedAt?: number | null;
  } | null;
}

export interface PublicLinkRow {
  readonly id: string;
  readonly kind: PublicLinkKind;
  readonly token: string;
  readonly title: string;
  readonly postId?: string | null;
  readonly agentConversationId?: string | null;
  readonly passportMemberId?: string | null;
  readonly messageId?: string | null;
  readonly storyId?: string | null;
  readonly shape?: PublicLinkShape;
  readonly createdAt: number;
  readonly snapshotAt: number;
  readonly team?: PublicLinkTeamRow | null;
  readonly createdBy?: PublicLinkCreatorRow | null;
}

export interface PublicRecapRow {
  readonly id: string;
  readonly postId: string | null;
  readonly title?: string | null;
  readonly recapShareToken?: string | null;
  readonly recapSharedAt?: number | null;
  readonly createdAt: number;
  readonly team?: PublicLinkTeamRow | null;
}

export type PublicLinksTab = "links" | "recaps";

export type PublicLinksCopySurface = Exclude<
  FrontendAnalyticsEventProperties["public_link_copied"]["link_surface"],
  "dialog"
>;
