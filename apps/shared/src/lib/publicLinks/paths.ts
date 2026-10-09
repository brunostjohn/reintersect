import type { PublicLinkPermalinkOptions } from "@reintersect/effect/schema/permalinkUrls";
import {
  getPublicLinkPermalink,
  PUBLIC_LINK_SEGMENTS,
} from "@reintersect/effect/schema/permalinkUrls";
import { Record } from "effect";

export const PUBLIC_LINK_OG_IMAGE_SEGMENT = "/og.png"; // i18n-ignore: route segment

const SEGMENT_PATTERN = Record.values(PUBLIC_LINK_SEGMENTS).join("|");

const PAGE_PATH = new RegExp(`^/(?:${SEGMENT_PATTERN})/[^/]+$`, "u");

const EMBED_PATH = new RegExp(`^/embed/(?:${SEGMENT_PATTERN})/[^/]+$`, "u");

const OEMBED_PATH = "/oembed";

export const publicLinkOembedUrl = (link: PublicLinkPermalinkOptions) =>
  `${new URL(OEMBED_PATH, link.origin)}?${new URLSearchParams({
    url: getPublicLinkPermalink(link),
    format: "json",
  })}`;

export const isPublicLinkPath = (pathname: string) => PAGE_PATH.test(pathname);

export const isPublicLinkEmbedPath = (pathname: string) => EMBED_PATH.test(pathname);
