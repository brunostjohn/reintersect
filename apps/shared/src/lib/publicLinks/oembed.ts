import type { PublicLinkPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { m } from "@reintersect/copy/messages";
import {
  getPublicLinkEmbedHtml,
  getPublicLinkPermalink,
  PUBLIC_LINK_EMBED_HEIGHT,
  PUBLIC_LINK_EMBED_WIDTH,
  parsePublicLinkUrl,
} from "@reintersect/effect/schema/permalinkUrls";
import { Option, pipe } from "effect";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH, REINTERSECT_HOME_URL } from "$lib/constants";
import { PUBLIC_LINK_OG_IMAGE_SEGMENT } from "./paths";

const OEMBED_CACHE_AGE_SECONDS = 3600;

export interface OembedPageUrlOptions {
  readonly url: string | null;
  readonly shareOrigin: string;
}

export const parseOembedPageUrl = ({ url, shareOrigin }: OembedPageUrlOptions) =>
  pipe(
    Option.fromNullable(url),
    Option.filter((value) => URL.canParse(value)),
    Option.filter((value) => new URL(value).origin === new URL(shareOrigin).origin),
    Option.flatMap((value) =>
      Option.fromNullable(parsePublicLinkUrl(value, { extraOrigins: [shareOrigin] })),
    ),
  );

export const oembedWidth = (maxwidth: string | null) =>
  pipe(
    Option.fromNullable(maxwidth),
    Option.map((value) => Number.parseInt(value, 10)),
    Option.filter((value) => value > 0),
    Option.match({
      onNone: () => PUBLIC_LINK_EMBED_WIDTH,
      onSome: (value) => Math.min(PUBLIC_LINK_EMBED_WIDTH, value),
    }),
  );

export interface PublicLinkOembedOptions extends PublicLinkPathOptions {
  readonly origin: string;
  readonly title: string;
  readonly width: number;
}

export const publicLinkOembed = ({ origin, title, width, ...path }: PublicLinkOembedOptions) => ({
  type: "rich",
  version: "1.0",
  title,
  provider_name: "Reintersect", // i18n-ignore: product name
  provider_url: REINTERSECT_HOME_URL,
  html: getPublicLinkEmbedHtml({
    origin,
    ...path,
    frameTitle: m.public_links_embed_frame_title({ title }),
    width,
  }),
  width,
  height: PUBLIC_LINK_EMBED_HEIGHT,
  thumbnail_url: `${getPublicLinkPermalink({ origin, ...path })}${PUBLIC_LINK_OG_IMAGE_SEGMENT}`,
  thumbnail_width: OG_IMAGE_WIDTH,
  thumbnail_height: OG_IMAGE_HEIGHT,
  cache_age: OEMBED_CACHE_AGE_SECONDS,
});
