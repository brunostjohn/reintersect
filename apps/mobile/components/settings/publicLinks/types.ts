import type { PublicLinkKind, PublicLinkListKind } from "@reintersect/effect/publicLinks";
import type { DateTime } from "effect";
import type { Href } from "expo-router";
import type { PublicLinkShareEventProperties } from "@/lib/analytics";

export interface PublicLinkTeamRow {
  readonly name: string;
  readonly emoji: string;
}

export interface PublicLinkCreatorRow {
  readonly id: string;
  readonly user?: {
    readonly name: string;
    readonly firstName?: string | null;
    readonly lastName?: string | null;
  } | null;
}

export interface PublicLinkRow {
  readonly id: string;
  readonly kind: PublicLinkKind;
  readonly token: string;
  readonly title: string;
  readonly postId?: string | null;
  readonly agentConversationId?: string | null;
  readonly createdAt: number;
  readonly snapshotAt: number;
  readonly team?: PublicLinkTeamRow | null;
  readonly createdBy?: PublicLinkCreatorRow | null;
}

export interface PublicRecapRow {
  readonly id: string;
  readonly title?: string | null;
  readonly recapShareToken?: string | null;
  readonly recapSharedAt?: number | null;
  readonly createdAt: number;
  readonly team?: PublicLinkTeamRow | null;
}

export interface PublicLinkCircle {
  readonly name: string;
  readonly emoji: string | null;
}

export interface PublicLinkSharer {
  readonly memberId: string;
  readonly name: string;
}

export interface WorkspacePublicRecap {
  readonly callId: string;
  readonly token: string;
  readonly title: string | null;
  readonly sharedAt: DateTime.Utc;
  readonly sharedBy: PublicLinkSharer | null;
  readonly circle: PublicLinkCircle | null;
}

export interface PublicLinkListItem {
  readonly id: string;
  readonly kind: PublicLinkListKind;
  readonly title: string;
  readonly url: string;
  readonly sourceRoute: Href | null;
  readonly circle: PublicLinkCircle | null;
  readonly sharedAt: number;
  readonly snapshotAt: number;
  readonly sharer: PublicLinkSharer | null;
}

export type PublicLinksListStatus = "loading" | "failed" | "ready";

export interface PublicLinksListState {
  readonly status: PublicLinksListStatus;
  readonly items: ReadonlyArray<PublicLinkListItem>;
  readonly loadingMore: boolean;
  readonly loadMore: () => void;
}

export type PublicLinksTab = "links" | "recaps";

export type PublicLinksSettingsSurface = Exclude<
  PublicLinkShareEventProperties["link_surface"],
  "dialog"
>;
