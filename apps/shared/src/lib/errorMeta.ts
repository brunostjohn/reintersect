import type { MetaTagsProps } from "svelte-meta-tags";
import type { SharedErrorView } from "$lib/errorCopy";
import { m } from "@reintersect/copy/messages";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SHARED_ROBOTS,
  SHARED_TWITTER_HANDLE,
} from "$lib/constants";
import { sharedErrorCopy } from "$lib/errorCopy";
import { ERROR_CARD_PATHS, errorCard } from "$lib/og/errorCard";

interface SharedErrorMetaOptions {
  readonly view: SharedErrorView;
  readonly origin: string;
  readonly path: string;
}

export const sharedErrorMeta = ({ view, origin, path }: SharedErrorMetaOptions) => {
  const writing = view === "notReady";
  const { title, hint } = sharedErrorCopy(view);
  const description = writing ? m.calls_recap_share_not_ready_preview() : hint;
  const card = errorCard(writing ? "writing" : "unavailable");
  const base = origin.replace(/\/+$/u, "");
  const image = `${base}${ERROR_CARD_PATHS[card.id]}`;

  return {
    title: m.calls_recap_share_error_page_title({ title }),
    description,
    robots: SHARED_ROBOTS,
    openGraph: {
      url: `${base}${path}`,
      type: "website",
      siteName: m.sidebar_chrome_brand_name(),
      title,
      description,
      images: [
        {
          url: image,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          type: "image/png",
          alt: card.title,
        },
      ],
    },
    twitter: {
      cardType: "summary_large_image",
      site: SHARED_TWITTER_HANDLE,
      title,
      description,
      image,
      imageAlt: card.title,
    },
  } satisfies MetaTagsProps;
};
