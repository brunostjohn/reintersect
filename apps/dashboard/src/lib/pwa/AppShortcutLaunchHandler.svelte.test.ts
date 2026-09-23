import type { AfterNavigate } from "@sveltejs/kit";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppShortcutLaunchHandler from "$lib/pwa/AppShortcutLaunchHandler.svelte";

const mocks = vi.hoisted(() => ({
  afterNavigate: vi.fn(),
  openFrom: vi.fn(),
  openPalette: vi.fn(),
  replaceState: vi.fn(),
}));

vi.mock("$app/navigation", () => ({
  afterNavigate: mocks.afterNavigate,
  replaceState: mocks.replaceState,
}));

vi.mock("$app/state", () => ({
  page: { state: { launchSource: "test" } },
}));

vi.mock("$lib/components/composer", () => ({
  composerState: { openFrom: mocks.openFrom },
}));

vi.mock("$lib/components/palette/paletteState.svelte", () => ({
  paletteState: { openFrom: mocks.openPalette },
}));

const runNavigation = (url: string) => {
  const callback = mocks.afterNavigate.mock.calls[0]?.[0];
  if (!callback) throw new Error("afterNavigate callback was not registered");

  callback({
    to: { url: new URL(url) },
  } as AfterNavigate);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AppShortcutLaunchHandler", () => {
  it("consumes an initial app shortcut after the authenticated handler mounts", () => {
    render(AppShortcutLaunchHandler);

    runNavigation("https://app.reintersect.com/?compose=true");

    expect(mocks.openFrom).toHaveBeenCalledExactlyOnceWith({
      entrypoint: "app_shortcut",
    });
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      new URL("https://app.reintersect.com/"),
      { launchSource: "test" },
    );
  });

  it("consumes a later client navigation and preserves unrelated URL state", () => {
    render(AppShortcutLaunchHandler);

    runNavigation("https://app.reintersect.com/circles/design");
    runNavigation("https://app.reintersect.com/?compose=true&unread=true#notifications");

    expect(mocks.openFrom).toHaveBeenCalledExactlyOnceWith({
      entrypoint: "app_shortcut",
    });
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      new URL("https://app.reintersect.com/?unread=true#notifications"),
      { launchSource: "test" },
    );
  });

  it("does not consume other compose values", () => {
    render(AppShortcutLaunchHandler);

    runNavigation("https://app.reintersect.com/circles/design?compose=false");

    expect(mocks.openFrom).not.toHaveBeenCalled();
    expect(mocks.openPalette).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });

  it("opens the palette from the search shortcut and strips the param", () => {
    render(AppShortcutLaunchHandler);

    runNavigation("https://app.reintersect.com/?search=&unread=true");

    expect(mocks.openPalette).toHaveBeenCalledExactlyOnceWith({
      entrypoint: "app_shortcut",
      category: "everything",
    });
    expect(mocks.openFrom).not.toHaveBeenCalled();
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      new URL("https://app.reintersect.com/?unread=true"),
      { launchSource: "test" },
    );
  });

  it("opens the palette on the requested category", () => {
    render(AppShortcutLaunchHandler);

    runNavigation("https://app.reintersect.com/circles/design?search=agent_chats#top");

    expect(mocks.openPalette).toHaveBeenCalledExactlyOnceWith({
      entrypoint: "app_shortcut",
      category: "agentChats",
    });
    expect(mocks.replaceState).toHaveBeenCalledExactlyOnceWith(
      new URL("https://app.reintersect.com/circles/design#top"),
      { launchSource: "test" },
    );
  });
});
