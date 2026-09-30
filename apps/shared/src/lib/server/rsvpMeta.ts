import type { MetaTagsProps } from "svelte-meta-tags";
import type { SharedRsvp } from "$lib/types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SHARED_ROBOTS,
  SHARED_TWITTER_HANDLE,
} from "$lib/constants";
import { rsvpTitle } from "$lib/rsvp";
import { formatInviteTime } from "$lib/rsvpTime";

interface RsvpMetaTagsOptions {
  readonly rsvp: SharedRsvp;
  readonly pageUrl: string;
}

export const rsvpMetaTags = ({ rsvp, pageUrl }: RsvpMetaTagsOptions) => {
  const title = rsvpTitle(rsvp.call);
  const { name } = rsvp.inviter;
  const description = Option.match(Option.fromNullable(rsvp.call.scheduledFor), {
    onNone: () => m.calls_rsvp_description({ name }),
    onSome: (at) => m.calls_rsvp_description_timed({ name, when: formatInviteTime(at, false) }),
  });
  const image = `${pageUrl}/og.png`;
  const imageAlt = m.calls_rsvp_og_alt({ name, title });

  return {
    title: m.calls_rsvp_page_title({ title }),
    description,
    canonical: pageUrl,
    robots: SHARED_ROBOTS,
    openGraph: {
      url: pageUrl,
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
