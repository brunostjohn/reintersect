import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import type { CirclePaneContent } from "./types";
import { rememberedPaneKey } from "$lib/preferences/circlePaneMemory";
import {
  aboutUrl,
  openAboutFrom,
  openPaneConversationId,
  paneContentOf,
  paneUrl,
} from "./paneUrls";

interface EntryPaneOptions {
  readonly url: URL;
  readonly state: App.PageState;
  readonly canonicalId: string | undefined;
}

export interface EntryPane {
  readonly known: boolean;
  readonly restored: boolean;
  readonly content: CirclePaneContent | undefined;
}

export const entryPaneOf = ({ url, state, canonicalId }: EntryPaneOptions) => {
  const conversationId = canonicalId ?? openPaneConversationId({ url, state });
  const aboutOpen = conversationId === undefined && openAboutFrom({ url, state });
  const content = paneContentOf({ conversationId, aboutOpen });

  return {
    known:
      content !== undefined || state.circlePane !== undefined || state.circleAbout !== undefined,
    restored: content !== undefined && state.circlePaneRestored === true,
    content,
  };
};

export const entryPaneKey = (content: CirclePaneContent | undefined) =>
  content === undefined ? "closed" : rememberedPaneKey(content);

interface VisiblePaneOptions {
  readonly entry: EntryPane;
  readonly view: CircleChatView;
  readonly remembered: CirclePaneContent | undefined;
}

export const visiblePane = ({ entry, view, remembered }: VisiblePaneOptions) => {
  if (entry.known) return { content: entry.content, restored: entry.restored, hidden: false };
  if (view === "files")
    return { content: undefined, restored: false, hidden: remembered !== undefined };

  return { content: remembered, restored: remembered !== undefined, hidden: false };
};

export const restoredPaneHref = (url: URL, content: CirclePaneContent | undefined) => {
  const next =
    content?.kind === "about" ? aboutUrl(url, true) : paneUrl(url, content?.postId ?? null);

  return `${next.pathname}${next.search}${url.hash}`;
};

export const restoredPaneState = (state: App.PageState, content: CirclePaneContent | undefined) => {
  if (content === undefined) return { ...state, circlePane: null };
  if (content.kind === "about") return { ...state, circleAbout: true, circlePaneRestored: true };

  return { ...state, circlePane: content.postId, circlePaneRestored: true };
};
