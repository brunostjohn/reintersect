import type { CirclePaneContent } from "./types";
import { circlePath, conversationPath } from "@reintersect/effect/schema";
import {
  CIRCLE_PANE_PARAM,
  paneConversationIdFrom,
} from "$lib/components/circleChat/shell/circleViews";

export const CIRCLE_ABOUT_PARAM = "about";

const EMPTY_ABOUT_VALUE = new RegExp(`(^\\?|&)${CIRCLE_ABOUT_PARAM}=(?=&|$)`);

interface PaneHrefOptions {
  readonly url: URL;
  readonly teamSlug: string;
  readonly postId: string | null;
  readonly canonical: boolean;
}

export const paneUrl = (url: URL, postId: string | null) => {
  const next = new URL(url);

  next.searchParams.delete(CIRCLE_ABOUT_PARAM);
  if (postId === null) next.searchParams.delete(CIRCLE_PANE_PARAM);
  else next.searchParams.set(CIRCLE_PANE_PARAM, postId);
  next.hash = "";

  return next;
};

export const paneHref = ({ url, teamSlug, postId, canonical }: PaneHrefOptions) => {
  if (!canonical) {
    const next = paneUrl(url, postId);

    return `${next.pathname}${next.search}`;
  }

  return postId === null ? circlePath({ teamSlug }) : conversationPath({ postId, teamSlug });
};

export const aboutUrl = (url: URL, open: boolean) => {
  const next = new URL(url);

  next.searchParams.delete(CIRCLE_PANE_PARAM);
  next.searchParams.delete(CIRCLE_ABOUT_PARAM);
  if (open) next.searchParams.append(CIRCLE_ABOUT_PARAM, "");
  next.search = next.search.replace(EMPTY_ABOUT_VALUE, `$1${CIRCLE_ABOUT_PARAM}`);
  next.hash = "";

  return next;
};

export const circleAboutPath = (teamSlug: string) =>
  `${circlePath({ teamSlug })}?${CIRCLE_ABOUT_PARAM}`;

interface AboutHrefOptions {
  readonly url: URL;
  readonly teamSlug: string;
  readonly open: boolean;
  readonly canonical: boolean;
}

export const aboutHref = ({ url, teamSlug, open, canonical }: AboutHrefOptions) => {
  if (canonical) return open ? circleAboutPath(teamSlug) : circlePath({ teamSlug });

  const next = aboutUrl(url, open);

  return `${next.pathname}${next.search}`;
};

interface PaneLocation {
  readonly url: URL;
  readonly state: App.PageState;
}

export const openPaneConversationId = ({ url, state }: PaneLocation) =>
  state.circlePane === null ? undefined : (state.circlePane ?? paneConversationIdFrom(url));

export const openAboutFrom = ({ url, state }: PaneLocation) =>
  state.circleAbout ?? url.searchParams.has(CIRCLE_ABOUT_PARAM);

interface PaneContentOptions {
  readonly conversationId: string | undefined;
  readonly aboutOpen: boolean;
}

export const paneContentOf = ({
  conversationId,
  aboutOpen,
}: PaneContentOptions): CirclePaneContent | undefined => {
  if (conversationId !== undefined) return { kind: "conversation", postId: conversationId };
  if (aboutOpen) return { kind: "about" };

  return undefined;
};
