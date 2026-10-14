import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import type { CirclePaneContent } from "./types";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePaneNavigation } from "./usePaneNavigation.svelte";

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  pushState: vi.fn(),
  replaceState: vi.fn(),
}));

const live = $state({
  url: new URL("https://app.test/circles/launch/conversations"),
  state: {} as App.PageState,
  phone: true,
  navigatingTo: null as URL | null,
  remembered: undefined as CirclePaneContent | undefined,
});

const memory = {
  ready: true,
  get current() {
    return live.remembered;
  },
  remember: vi.fn(),
  forget: vi.fn(),
};

vi.mock("$app/navigation", () => ({
  goto: mocks.goto,
  pushState: mocks.pushState,
  replaceState: mocks.replaceState,
}));
vi.mock("$app/state", () => ({
  page: {
    get url() {
      return live.url;
    },
    get state() {
      return live.state;
    },
  },
  navigating: {
    get to() {
      return live.navigatingTo;
    },
  },
}));
vi.mock("@reintersect/ui", () => ({
  IsPhone: class StubIsPhone {
    get current() {
      return live.phone;
    }
  },
}));

const back = vi.spyOn(history, "back").mockImplementation(() => undefined);

const mount = (canonicalId?: string, view: CircleChatView = "conversations") => {
  const created: { nav?: ReturnType<typeof usePaneNavigation> } = {};
  const dispose = $effect.root(() => {
    created.nav = usePaneNavigation({
      teamSlug: () => "launch",
      view: () => view,
      canonicalId: () => canonicalId,
      memory,
      jumpInChat: vi.fn(),
    });
  });

  flushSync();

  if (!created.nav) throw new Error("pane navigation was not created");

  return { nav: created.nav, dispose };
};

const resetLive = (url: string) => {
  live.url = new URL(url);
  live.state = {};
  live.navigatingTo = null;
  live.remembered = undefined;
};

describe("usePaneNavigation on a phone", () => {
  beforeEach(() => {
    resetLive("https://app.test/circles/launch/conversations?tab=needsMe");
    live.phone = true;
  });

  it("opens the pane as a shallow history entry that keeps the ?c link", () => {
    const { nav, dispose } = mount();

    nav.open("post-1");

    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe",
      { circlePane: null },
    );
    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe&c=post-1",
      { circlePane: "post-1" },
    );
    expect(mocks.goto).not.toHaveBeenCalled();

    live.state = { circlePane: "post-1" };

    expect(nav.conversationId).toBe("post-1");

    dispose();
  });

  it("swaps conversations in place and closes with one step back", () => {
    live.state = { circlePane: "post-1" };

    const { nav, dispose } = mount();

    nav.open("post-2");

    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe&c=post-2",
      { circlePane: "post-2" },
    );
    expect(mocks.pushState).not.toHaveBeenCalled();

    nav.close();

    expect(back).toHaveBeenCalledOnce();
    expect(mocks.goto).not.toHaveBeenCalled();

    dispose();
  });

  it("closes a ?c deep link by replacing the entry", () => {
    live.url = new URL("https://app.test/circles/launch/conversations?c=post-1");

    const { nav, dispose } = mount();

    expect(nav.conversationId).toBe("post-1");

    nav.close();

    expect(back).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith("/circles/launch/conversations", {
      circlePane: null,
    });

    live.state = { circlePane: null };

    expect(nav.conversationId).toBeUndefined();

    dispose();
  });

  it("does nothing when no pane is open", () => {
    const { nav, dispose } = mount();

    nav.close();

    expect(back).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();

    dispose();
  });

  it("keeps real navigation on the canonical conversation page", () => {
    const { nav, dispose } = mount("post-1");

    nav.open("post-2");

    expect(mocks.pushState).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/launch/conversation/post-2", {
      keepFocus: true,
      noScroll: true,
      replaceState: false,
    });

    dispose();
  });
});

describe("usePaneNavigation on a wider screen", () => {
  beforeEach(() => {
    resetLive("https://app.test/circles/launch/conversations");
    live.phone = false;
  });

  it("opens and closes as shallow history entries so no route navigation runs", () => {
    const { nav, dispose } = mount();

    nav.open("post-1");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?c=post-1",
      { circlePane: "post-1" },
    );

    live.state = { circlePane: "post-1" };
    nav.close();

    expect(back).toHaveBeenCalledOnce();
    expect(mocks.goto).not.toHaveBeenCalled();

    dispose();
  });
});

describe("usePaneNavigation with About", () => {
  beforeEach(() => {
    resetLive("https://app.test/circles/launch/conversations?tab=needsMe");
    live.phone = true;
  });

  it("opens About on a phone as a shallow entry and closes it with one step back", () => {
    const { nav, dispose } = mount();

    nav.openAbout("header");

    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe&about",
      { circlePane: null, circleAbout: true, circleAboutFrom: "header" },
    );

    live.state = { circleAbout: true, circleAboutFrom: "header" };

    expect(nav.aboutOpen).toBe(true);
    expect(nav.content).toEqual({ kind: "about" });
    expect(nav.aboutSource).toBe("header");

    nav.close();

    expect(back).toHaveBeenCalledOnce();

    dispose();
  });

  it("toggles About as shallow entries on a wider screen", () => {
    live.phone = false;

    const { nav, dispose } = mount();

    nav.toggleAbout("header");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe&about",
      { circlePane: null, circleAbout: true, circleAboutFrom: "header" },
    );

    live.state = { circleAbout: true, circleAboutFrom: "header" };

    expect(nav.aboutOpen).toBe(true);

    nav.toggleAbout("header");

    expect(back).toHaveBeenCalledOnce();

    dispose();
  });

  it("closes an ?about deep link by replacing the entry", () => {
    live.phone = false;
    live.url = new URL("https://app.test/circles/launch/conversations?tab=needsMe&about");

    const { nav, dispose } = mount();

    expect(nav.aboutOpen).toBe(true);

    nav.toggleAbout("header");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/conversations?tab=needsMe",
      { circleAbout: false },
    );

    live.state = { circleAbout: false };

    expect(nav.aboutOpen).toBe(false);

    dispose();
  });

  it("reads an ?about deep link as opened from the URL", () => {
    live.url = new URL("https://app.test/circles/launch?about");

    const { nav, dispose } = mount();

    expect(nav.aboutOpen).toBe(true);
    expect(nav.aboutSource).toBe("url");

    dispose();
  });

  it("lets an open conversation win over ?about", () => {
    live.url = new URL("https://app.test/circles/launch?about&c=post-1");

    const { nav, dispose } = mount();

    expect(nav.aboutOpen).toBe(false);
    expect(nav.content).toEqual({ kind: "conversation", postId: "post-1" });

    dispose();
  });

  it("leaves the canonical conversation page for the chat with About open", () => {
    const { nav, dispose } = mount("post-1");

    nav.openAbout("header");

    expect(mocks.pushState).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/launch?about", {
      keepFocus: true,
      noScroll: true,
      state: { circleAboutFrom: "header" },
    });

    dispose();
  });
});

describe("usePaneNavigation with a remembered pane", () => {
  const remembered: CirclePaneContent = { kind: "conversation", postId: "post-1" };

  beforeEach(() => {
    resetLive("https://app.test/circles/launch/board#chat-message-1");
    live.phone = false;
    live.remembered = remembered;
  });

  it("restores the circle's pane on a view URL without one and pins it into the entry", () => {
    const { nav, dispose } = mount(undefined, "board");

    expect(nav.content).toEqual(remembered);
    expect(nav.restored).toBe(true);
    expect(mocks.pushState).not.toHaveBeenCalled();
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/board?c=post-1#chat-message-1",
      { circlePane: "post-1", circlePaneRestored: true },
    );

    dispose();
  });

  it("waits for the navigation to land before pinning", () => {
    live.navigatingTo = new URL("https://app.test/circles/launch/board");

    const { nav, dispose } = mount(undefined, "board");

    expect(nav.content).toEqual(remembered);
    expect(mocks.replaceState).not.toHaveBeenCalled();

    live.navigatingTo = null;
    flushSync();

    expect(mocks.replaceState).toHaveBeenCalledOnce();

    dispose();
  });

  it("restores About the same way", () => {
    live.remembered = { kind: "about" };

    const { nav, dispose } = mount(undefined, "board");

    expect(nav.aboutOpen).toBe(true);
    expect(nav.restored).toBe(true);
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      "/circles/launch/board?about#chat-message-1",
      { circleAbout: true, circlePaneRestored: true },
    );

    dispose();
  });

  it("hides the pane on Files without touching the memory or the entry", () => {
    const { nav, dispose } = mount(undefined, "files");

    expect(nav.content).toBeUndefined();
    expect(nav.hidden).toBe(true);
    expect(mocks.replaceState).not.toHaveBeenCalled();
    expect(memory.forget).not.toHaveBeenCalled();

    dispose();
  });

  it("still opens a conversation that Files names in the URL", () => {
    live.url = new URL("https://app.test/circles/launch/files?c=post-2");

    const { nav, dispose } = mount(undefined, "files");

    expect(nav.content).toEqual({ kind: "conversation", postId: "post-2" });
    expect(nav.restored).toBe(false);
    expect(memory.remember).toHaveBeenCalledExactlyOnceWith({
      kind: "conversation",
      postId: "post-2",
    });

    dispose();
  });

  it("never restores on a phone", () => {
    live.phone = true;

    const { nav, dispose } = mount(undefined, "board");

    expect(nav.content).toBeUndefined();
    expect(nav.remembered).toBeUndefined();
    expect(mocks.replaceState).not.toHaveBeenCalled();

    dispose();
  });

  it("leaves an entry that was closed closed, and forgets the pane there", () => {
    live.state = { circlePane: null };

    const { nav, dispose } = mount(undefined, "board");

    expect(nav.content).toBeUndefined();
    expect(memory.forget).toHaveBeenCalledOnce();
    expect(mocks.replaceState).not.toHaveBeenCalled();

    dispose();
  });

  it("closes a restored pane by replacing the entry and forgetting it", () => {
    live.state = { circlePane: "post-1", circlePaneRestored: true };

    const { nav, dispose } = mount(undefined, "board");

    nav.close();

    expect(back).not.toHaveBeenCalled();
    expect(memory.forget).toHaveBeenCalledOnce();
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith("/circles/launch/board", {
      circlePane: null,
    });

    dispose();
  });

  it("pushes a conversation opened over a restored pane, so back returns to it", () => {
    live.state = { circlePane: "post-1", circlePaneRestored: true };

    const { nav, dispose } = mount(undefined, "board");

    nav.open("post-2");

    expect(mocks.replaceState).not.toHaveBeenCalled();
    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith("/circles/launch/board?c=post-2", {
      circlePane: "post-2",
    });

    dispose();
  });

  it("leaves history alone when the open conversation is opened again", () => {
    live.state = { circlePane: "post-1", circlePaneRestored: true };

    const { nav, dispose } = mount(undefined, "board");

    nav.open("post-1");

    expect(mocks.pushState).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();

    dispose();
  });

  it("closes a pushed pane with one step back and forgets it", () => {
    live.state = { circlePane: "post-2" };

    const { nav, dispose } = mount(undefined, "board");

    expect(memory.remember).toHaveBeenCalledExactlyOnceWith({
      kind: "conversation",
      postId: "post-2",
    });

    nav.close();

    expect(back).toHaveBeenCalledOnce();
    expect(memory.forget).toHaveBeenCalledOnce();

    dispose();
  });

  it("keeps a merged redirect in place on a restored entry", () => {
    live.state = { circlePane: "post-1", circlePaneRestored: true };

    const { nav, dispose } = mount(undefined, "board");

    nav.redirect("post-3");

    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith("/circles/launch/board?c=post-3", {
      circlePane: "post-3",
      circlePaneRestored: true,
    });

    dispose();
  });

  it("leaves the canonical conversation for the chat with the pane closed", () => {
    live.url = new URL("https://app.test/circles/launch/conversation/post-1");

    const { nav, dispose } = mount("post-1", "chat");

    nav.close();

    expect(memory.forget).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/launch", {
      keepFocus: true,
      noScroll: true,
      state: { circlePane: null },
    });

    dispose();
  });
});
