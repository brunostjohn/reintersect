import type { PublicLinkListKind } from "@reintersect/effect/publicLinks";
import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
import type { DateTime } from "effect";

export interface PublicLinkCircle {
  readonly name: string;
  readonly emoji: string | null;
}

export interface PublicLinkSharer {
  readonly memberId: string;
  readonly name: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

export interface PublicLinkListItem {
  readonly id: string;
  readonly kind: PublicLinkListKind;
  readonly shape: PublicLinkShape;
  readonly title: string;
  readonly url: string;
  readonly sourceHref: string | null;
  readonly circle: PublicLinkCircle | null;
  readonly sharedAt: number;
  readonly snapshotAt: number;
  readonly sharer: PublicLinkSharer | null;
}

export interface WorkspacePublicRecap {
  readonly callId: string;
  readonly token: string;
  readonly title: string | null;
  readonly sharedAt: DateTime.Utc;
  readonly sharedBy: PublicLinkSharer | null;
  readonly circle: PublicLinkCircle | null;
}

export interface WorkspacePublicRecapPage {
  readonly recaps: ReadonlyArray<WorkspacePublicRecap>;
  readonly nextCursor: string | null;
}
