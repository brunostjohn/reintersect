import type { PUBLIC_LINK_SEGMENTS } from "@reintersect/effect/schema/permalinkUrls";
import type { PublicLinkEncoded, PublicLinkKind } from "@reintersect/effect/types/publicLink";
import type { Data } from "effect";
import type { SharedPublicLinkUnavailableError } from "$lib/server/errors";

export type PublicLinkWire = PublicLinkEncoded;

export type PublicLinkSegment = (typeof PUBLIC_LINK_SEGMENTS)[PublicLinkKind];

export interface PublicLinkRoute {
  readonly segment: PublicLinkSegment;
  readonly token: string;
}

export type PublicLinkUnavailableReason = SharedPublicLinkUnavailableError["reason"];

export type PublicLinkPageState = Data.TaggedEnum<{
  Ready: { readonly link: PublicLinkWire };
  Missing: Record<never, never>;
  Unavailable: { readonly reason: PublicLinkUnavailableReason };
}>;
