import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import type { CircleAboutSource, CirclePaneRemembered } from "./types";
import { chatMessagePath } from "@reintersect/effect/schema";
import { IsPhone } from "@reintersect/ui";
import { Struct } from "effect";
import { untrack } from "svelte";
import { goto, pushState, replaceState } from "$app/navigation";
import { navigating, page } from "$app/state";
import {
  entryPaneKey,
  entryPaneOf,
  restoredPaneHref,
  restoredPaneState,
  visiblePane,
} from "./paneEntry";
import { aboutHref, paneHref } from "./paneUrls";

interface PaneNavigationOptions {
  readonly teamSlug: () => string;
  readonly view: () => CircleChatView;
  readonly canonicalId: () => string | undefined;
  readonly memory: CirclePaneRemembered;
  readonly jumpInChat: (messageId: string) => void;
}

type AboutOpener = Exclude<CircleAboutSource, "url">;

const freshState = () => Struct.omit(page.state, "circlePaneRestored");

export const usePaneNavigation = ({
  teamSlug,
  view,
  canonicalId,
  memory,
  jumpInChat,
}: PaneNavigationOptions) => {
  const isPhone = new IsPhone();

  const entry = $derived(
    entryPaneOf({ url: page.url, state: page.state, canonicalId: canonicalId() }),
  );
  const remembered = $derived(isPhone.current ? undefined : memory.current);
  const visible = $derived(visiblePane({ entry, view: view(), remembered }));
  const content = $derived(visible.content);
  const conversationId = $derived(content?.kind === "conversation" ? content.postId : undefined);
  const aboutOpen = $derived(content?.kind === "about");
  const entryKey = $derived(entry.known ? entryPaneKey(entry.content) : undefined);
  const shallow = $derived(canonicalId() === undefined);

  const hrefFor = (postId: string | null) =>
    paneHref({
      url: page.url,
      teamSlug: teamSlug(),
      postId,
      canonical: canonicalId() !== undefined,
    });

  const aboutHrefFor = (shown: boolean) =>
    aboutHref({
      url: page.url,
      teamSlug: teamSlug(),
      open: shown,
      canonical: canonicalId() !== undefined,
    });

  const pin = () => {
    if (entry.known) return;

    replaceState(restoredPaneHref(page.url, content), restoredPaneState(page.state, content));
  };

  $effect(() => {
    if (entry.known || content === undefined || navigating.to !== null) return;

    untrack(pin);
  });

  $effect(() => {
    if (entryKey === undefined || !memory.ready) return;

    untrack(() => {
      if (entry.content === undefined) memory.forget();
      else memory.remember(entry.content);
    });
  });

  const open = (postId: string) => {
    if (conversationId === postId) return;

    if (!shallow) {
      void goto(hrefFor(postId), { keepFocus: true, noScroll: true, replaceState: false });
      return;
    }

    const state = { ...freshState(), circlePane: postId };

    if (typeof page.state.circlePane === "string" && !entry.restored) {
      replaceState(hrefFor(postId), state);
      return;
    }

    pin();
    pushState(hrefFor(postId), state);
  };

  const openAbout = (from: AboutOpener) => {
    if (!shallow) {
      void goto(aboutHrefFor(true), {
        keepFocus: true,
        noScroll: true,
        state: { circleAboutFrom: from },
      });
      return;
    }

    const state = { ...freshState(), circlePane: null, circleAbout: true, circleAboutFrom: from };

    if (page.state.circleAbout === true && !entry.restored) {
      replaceState(aboutHrefFor(true), state);
      return;
    }

    pin();
    pushState(aboutHrefFor(true), state);
  };

  const closeAbout = () => {
    if (!aboutOpen) return;

    memory.forget();

    if (page.state.circleAbout === true && !entry.restored) {
      history.back();
      return;
    }
    if (shallow) {
      replaceState(aboutHrefFor(false), { ...freshState(), circleAbout: false });
      return;
    }

    void goto(aboutHrefFor(false), { keepFocus: true, noScroll: true });
  };

  const close = () => {
    if (conversationId === undefined) {
      closeAbout();
      return;
    }

    memory.forget();

    if (typeof page.state.circlePane === "string" && !entry.restored) {
      history.back();
      return;
    }
    if (shallow) {
      replaceState(hrefFor(null), { ...freshState(), circlePane: null });
      return;
    }

    void goto(hrefFor(null), { keepFocus: true, noScroll: true, state: { circlePane: null } });
  };

  const toggleAbout = (from: AboutOpener) => {
    if (aboutOpen) closeAbout();
    else openAbout(from);
  };

  const redirect = (postId: string) => {
    if (!shallow) {
      void goto(hrefFor(postId), { keepFocus: true, noScroll: true, replaceState: true });
      return;
    }

    const state = { ...page.state, circlePane: postId };

    replaceState(
      hrefFor(postId),
      visible.restored ? { ...state, circlePaneRestored: true } : state,
    );
  };

  const jump = (messageId: string) => {
    if (view() === "chat" && !isPhone.current) {
      jumpInChat(messageId);
      return;
    }

    void goto(chatMessagePath({ teamSlug: teamSlug(), messageId }));
  };

  return {
    get conversationId() {
      return conversationId;
    },
    get aboutOpen() {
      return aboutOpen;
    },
    get aboutSource() {
      return page.state.circleAboutFrom ?? "url";
    },
    get content() {
      return content;
    },
    get restored() {
      return visible.restored;
    },
    get hidden() {
      return visible.hidden;
    },
    get remembered() {
      return remembered;
    },
    open,
    close,
    openAbout,
    closeAbout,
    toggleAbout,
    redirect,
    jump,
  };
};
