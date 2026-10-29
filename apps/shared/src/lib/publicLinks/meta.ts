import type { MetaTagsProps } from "svelte-meta-tags";
import type { PublicLinkPageState, PublicLinkWire } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  PUBLIC_LINK_EMBED_HEIGHT,
  PUBLIC_LINK_EMBED_WIDTH,
} from "@reintersect/effect/schema/permalinkUrls";
import { Match, Option } from "effect";
import { connectMetaTags } from "$lib/connectMeta";
import { ERROR_CARD_PATHS, errorCard } from "$lib/og/errorCard";
import { PUBLIC_LINK_OG_IMAGE_SEGMENT } from "./paths";
import { publicLinkExcerpt, publicLinkTitle } from "./summary";

export const PUBLIC_LINK_THEME_COLOR = "#09090b";

const OEMBED_LINK_TYPE = "application/json+oembed"; // i18n-ignore: oEmbed discovery media type

const THEME_COLOR_TAGS = [{ name: "theme-color", content: PUBLIC_LINK_THEME_COLOR }];

type PublicLinkStateTag = Exclude<PublicLinkPageState["_tag"], "Ready">;

const fallbackDescription = (link: PublicLinkWire) =>
  Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ workspace }) =>
        m.public_links_viewer_description_post({ workspace: workspace.name }),
      decision: ({ workspace }) =>
        m.public_links_viewer_description_decision({ workspace: workspace.name }),
      agentChat: ({ workspace, payload }) =>
        m.public_links_viewer_description_chat({
          agent: payload.agent.name,
          workspace: workspace.name,
        }),
      passport: ({ sharer, workspace }) =>
        m.public_links_viewer_description_passport({
          name: sharer.name,
          workspace: workspace.name,
        }),
      chatMessage: ({ workspace }) =>
        m.public_links_viewer_description_message({ workspace: workspace.name }),
      chatConversation: ({ workspace, payload }) =>
        payload.shape === "outcome"
          ? m.public_links_viewer_description_outcome({ workspace: workspace.name })
          : m.public_links_viewer_description_post({ workspace: workspace.name }),
      story: ({ workspace }) =>
        m.public_links_viewer_description_story({ workspace: workspace.name }),
    }),
  );

export interface PublicLinkMetaTagsOptions {
  readonly link: PublicLinkWire;
  readonly shareOrigin: string;
  readonly pagePath: string;
  readonly embedPath: string;
  readonly oembedUrl: string;
}

export const publicLinkMetaTags = ({
  link,
  shareOrigin,
  pagePath,
  embedPath,
  oembedUrl,
}: PublicLinkMetaTagsOptions) => {
  const title = publicLinkTitle(link);
  const meta = connectMetaTags({
    title,
    pageTitle: m.public_links_viewer_page_title({ title }),
    description: Option.getOrElse(publicLinkExcerpt(link), () => fallbackDescription(link)),
    type: "article",
    shareOrigin,
    pagePath,
    imagePath: `${pagePath}${PUBLIC_LINK_OG_IMAGE_SEGMENT}`,
    imageAlt: m.public_links_viewer_og_alt({ title, workspace: link.workspace.name }),
  });

  return {
    ...meta,
    twitter: {
      ...meta.twitter,
      player: new URL(embedPath, shareOrigin).toString(),
      playerWidth: PUBLIC_LINK_EMBED_WIDTH,
      playerHeight: PUBLIC_LINK_EMBED_HEIGHT,
    },
    additionalLinkTags: [{ rel: "alternate", type: OEMBED_LINK_TYPE, href: oembedUrl, title }],
  } satisfies MetaTagsProps;
};

export const publicLinkStateCopy = Match.type<PublicLinkStateTag>().pipe(
  Match.when("Missing", () => ({
    title: m.public_links_viewer_missing_title(),
    hint: m.public_links_viewer_missing_hint(),
  })),
  Match.when("Unavailable", () => ({
    title: m.public_links_viewer_failed_title(),
    hint: m.public_links_viewer_failed_hint(),
  })),
  Match.exhaustive,
);

export interface PublicLinkStateMetaOptions {
  readonly state: PublicLinkStateTag;
  readonly shareOrigin: string;
  readonly pagePath: string;
}

export const publicLinkStateMeta = ({
  state,
  shareOrigin,
  pagePath,
}: PublicLinkStateMetaOptions) => {
  const { title, hint } = publicLinkStateCopy(state);

  return {
    ...connectMetaTags({
      title,
      pageTitle: m.public_links_viewer_page_title({ title }),
      description: hint,
      type: "website",
      shareOrigin,
      pagePath,
      imagePath: ERROR_CARD_PATHS.linkUnavailable,
      imageAlt: errorCard("linkUnavailable").title,
    }),
    additionalMetaTags: THEME_COLOR_TAGS,
  } satisfies MetaTagsProps;
};
