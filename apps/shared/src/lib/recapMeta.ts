import type { MetaTagsProps } from "svelte-meta-tags";
import type { SharedRecapFacts } from "$lib/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SHARED_ROBOTS,
  SHARED_TWITTER_HANDLE,
} from "$lib/constants";
import { sharedRecapTitle } from "$lib/recapFacts";

const DESCRIPTION_LIMIT = 200;

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const clipToWord = (text: string) =>
  `${text.slice(0, DESCRIPTION_LIMIT - 1).replace(/\s+\S*$/u, "")}…`;

const recapDescription = (text: string) => {
  const sentences = Array.map(
    Array.fromIterable(SENTENCES.segment(text)),
    ({ segment }) => segment,
  );
  const leads = Array.takeWhile(
    Array.drop(
      Array.scan(sentences, "", (lead, sentence) => lead + sentence),
      1,
    ),
    (lead) => lead.trim().length <= DESCRIPTION_LIMIT,
  );

  return Option.match(Array.last(leads), {
    onNone: () => clipToWord(text.trim()),
    onSome: (lead) => lead.trim(),
  });
};

interface RecapMetaTagsOptions {
  readonly recap: SharedRecapFacts;
  readonly pageUrl: string;
}

export const recapMetaTags = ({ recap, pageUrl }: RecapMetaTagsOptions) => {
  const title = sharedRecapTitle(recap);
  const description = recapDescription(recap.summary.overview.text);
  const image = `${pageUrl}/og.png`;
  const imageAlt = m.calls_recap_share_og_alt({ title, headline: recap.summary.headline });

  return {
    title: m.calls_recap_guest_page_title({ title }),
    description,
    canonical: pageUrl,
    robots: SHARED_ROBOTS,
    openGraph: {
      url: pageUrl,
      type: "article",
      siteName: m.sidebar_chrome_brand_name(),
      title,
      description,
      images: [
        {
          url: image,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          type: "image/png",
          alt: imageAlt,
        },
      ],
    },
    twitter: {
      cardType: "summary_large_image",
      site: SHARED_TWITTER_HANDLE,
      title,
      description,
      image,
      imageAlt,
    },
  } satisfies MetaTagsProps;
};
