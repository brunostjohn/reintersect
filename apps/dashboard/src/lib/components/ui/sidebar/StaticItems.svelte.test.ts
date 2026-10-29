import { getInitialActivityListQuery, queries } from "@reintersect/zero";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { goto } from "$app/navigation";
import AppPrefetches from "$lib/prefetches/AppPrefetches.svelte";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import StaticItemsHarness from "./StaticItemsHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  zeroQueries: [] as Array<() => unknown>,
  entryPrefetch: vi.fn(),
  homeState: { current: undefined as unknown, complete: true },
  startupIdle: { current: true },
  storyReader: { current: undefined as unknown },
  unreadStories: { current: undefined as unknown },
}));

const HOUR = 60 * 60 * 1000;

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/agents"), state: {} } }));
vi.mock("$lib/hooks", () => ({
  useIdleArmed: () => ({ current: true }),
  useUnreadCounts: () => ({ notifications: 4 }),
  useFeatureFlag: () => ({ flagValue: false }),
  useOrgPermissions: () => ({ hasRole: () => false }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.zeroQueries.push(query);
    const request = query() as { query?: { queryName?: string } } | undefined;
    const queryName = request?.query?.queryName;

    if (request === undefined) return { current: undefined };
    if (queryName === "home.state") return mocks.homeState;
    if (queryName === "stories.reader") return mocks.storyReader;
    if (queryName === "stories.unreadCount") return mocks.unreadStories;

    return { current: [{ id: "draft" }] };
  },
}));
vi.mock("$lib/prefetches/useActivityEntryPrefetch.svelte", () => ({
  useActivityEntryPrefetch: mocks.entryPrefetch,
}));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/hooks/useStartupIdle.svelte", () => ({
  useStartupIdle: () => mocks.startupIdle,
}));
vi.mock("$lib/prefetches/SettingsPrefetch.svelte", async () => ({
  default: (await import("./PrefetchProbe.test.svelte")).default,
}));
vi.mock("@reintersect/zero-svelte", async () => {
  const { onDestroy } = await import("svelte");

  return {
    usePrefetch: (getOptions: () => unknown) => {
      mocks.start(getOptions());
      onDestroy(mocks.stop);
      return {};
    },
  };
});

const pointer = (type: string, pointerType: string, movementX = 0) => {
  const event = new Event(type);
  Object.defineProperty(event, "pointerType", { value: pointerType });
  Object.defineProperty(event, "movementX", { value: movementX });
  Object.defineProperty(event, "movementY", { value: 0 });

  return event;
};

const hover = async (target: HTMLElement, pointerType = "mouse") => {
  await fireEvent(target, pointer("pointerenter", pointerType));
  await fireEvent(target, pointer("pointermove", pointerType, 3));
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();
};

const clickSettings = async (init: MouseEventInit = {}) => {
  const view = render(StaticItemsHarness);
  await tick();
  const handledBeforeBrowser = vi.fn();
  const stopNavigation = (event: MouseEvent) => {
    handledBeforeBrowser(event.defaultPrevented);
    event.preventDefault();
  };

  document.addEventListener("click", stopNavigation);
  await fireEvent.click(view.getByRole("link", { name: "Settings" }), init);
  document.removeEventListener("click", stopNavigation);

  return handledBeforeBrowser;
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  mocks.zeroQueries.length = 0;
  mocks.homeState.current = undefined;
  mocks.startupIdle.current = true;
  mocks.storyReader.current = undefined;
  mocks.unreadStories.current = undefined;
});

test("does not preload the notification list globally", async () => {
  render(AppPrefetches);
  await tick();

  expect(mocks.start).not.toHaveBeenCalled();
});

test("warms only Home once the pointer rests and releases then rearms with a two-minute TTL", async () => {
  vi.useFakeTimers();
  const view = render(StaticItemsHarness);
  await tick();
  const home = view.getByRole("link", { name: "Home" });
  const drafts = view.getByRole("link", { name: "Drafts" });

  expect(mocks.start).not.toHaveBeenCalled();
  await hover(drafts);
  expect(mocks.start).not.toHaveBeenCalled();
  await fireEvent(home, pointer("pointerenter", "mouse"));
  await fireEvent(home, pointer("pointermove", "mouse", 3));
  expect(mocks.start).not.toHaveBeenCalled();
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();
  const warmed = mocks.start.mock.calls.length;
  expect(warmed).toBeGreaterThan(0);
  expect(mocks.start.mock.calls.every(([options]) => options.ttl === "2m")).toBe(true);
  expect(home.getAttribute("href")).toBe("/");
  await fireEvent(home, new Event("pointerleave"));
  expect(mocks.stop).toHaveBeenCalledTimes(warmed);
  await hover(home);
  expect(mocks.start).toHaveBeenCalledTimes(2 * warmed);
  view.unmount();
  expect(mocks.stop).toHaveBeenCalledTimes(2 * warmed);
});

test("keeps the Home preload through keyboard focus and ignores touch hover", async () => {
  vi.useFakeTimers();
  const view = render(StaticItemsHarness);
  await tick();
  const home = view.getByRole("link", { name: "Home" });

  await hover(home, "touch");
  expect(mocks.start).not.toHaveBeenCalled();
  await fireEvent(home, new FocusEvent("focusin"));
  expect(mocks.start).toHaveBeenCalled();
  await fireEvent(home, new Event("pointerleave"));
  expect(mocks.stop).not.toHaveBeenCalled();
  await fireEvent(home, new FocusEvent("focusout"));
  expect(mocks.stop).toHaveBeenCalledTimes(mocks.start.mock.calls.length);
});

test("shows Activity with the unread count and no Home badge", async () => {
  const view = render(StaticItemsHarness);
  await tick();
  const activity = view.getByRole("link", { name: "Activity" });
  const home = view.getByRole("link", { name: "Home" });

  expect(activity.getAttribute("href")).toBe("/activity?from=sidebar");
  expect(activity.closest("li")?.textContent?.replace(/\s+/g, "")).toBe("Activity1");
  expect(home.closest("li")?.textContent?.replace(/\s+/g, "")).toBe("Home");
});

const unreadStory = (id: string) => ({
  id,
  createdAt: 0,
  readThroughAt: null,
  memberReads: undefined,
  revisions: [{ at: 2 * HOUR }],
  phaseChanges: [],
});

const rowText = (link: HTMLElement) => link.closest("li")?.textContent?.replace(/\s+/g, "");

test("shows how many stories changed since you last read them, from 99+ up, and nothing at zero", async () => {
  mocks.storyReader.current = { id: "member-1", createdAt: HOUR };
  mocks.unreadStories.current = [unreadStory("story-1"), unreadStory("story-2")];
  const view = render(StaticItemsHarness);
  await tick();

  expect(rowText(view.getByRole("link", { name: "Stories" }))).toBe("Stories2");

  cleanup();
  mocks.unreadStories.current = Array.from({ length: 100 }, (_, index) =>
    unreadStory(`story-${index}`),
  );
  const capped = render(StaticItemsHarness);
  await tick();

  expect(rowText(capped.getByRole("link", { name: "Stories" }))).toBe("Stories99+");

  cleanup();
  mocks.unreadStories.current = [];
  const none = render(StaticItemsHarness);
  await tick();

  expect(rowText(none.getByRole("link", { name: "Stories" }))).toBe("Stories");
});

test("asks for unread stories only once startup has revealed and gone idle", async () => {
  mocks.startupIdle.current = false;
  render(StaticItemsHarness);
  await tick();
  const requested = () => mocks.zeroQueries.map((query) => query());

  expect(requested()).not.toContainEqual(queries.stories.unreadCount());

  mocks.startupIdle.current = true;

  expect(requested()).toContainEqual(queries.stories.unreadCount());
});

test("asks for the unread count only once startup has revealed and gone idle", async () => {
  mocks.startupIdle.current = false;
  render(StaticItemsHarness);
  await tick();
  const requested = () => mocks.zeroQueries.map((query) => query());

  expect(requested()).not.toContainEqual(queries.activity.unreadCount());

  mocks.startupIdle.current = true;

  expect(requested()).toContainEqual(queries.activity.unreadCount());
});

test("mounts the settings sidebar, still hidden, only while the Settings link has intent", async () => {
  const view = render(StaticItemsHarness, { swap: true });
  await tick();
  const settings = view.getByRole("link", { name: "Settings" });
  const settingsSidebar = () =>
    view.queryByRole("navigation", { name: "Settings sidebar", hidden: true });

  expect(settingsSidebar()).toBeNull();
  await fireEvent(settings, new FocusEvent("focusin"));
  await tick();
  expect(settingsSidebar()).toBeTruthy();
  expect(settingsSidebar()?.closest("[data-sidebar-swap-layer]")?.getAttribute("aria-hidden")).toBe(
    "true",
  );
  await fireEvent(settings, new FocusEvent("focusout"));
  await tick();
  expect(settingsSidebar()).toBeNull();
});

test("warms Home's arrival window on Home intent", async () => {
  const lookedAt = Date.now() - 2 * HOUR;
  mocks.homeState.current = {
    lastActiveAt: lookedAt,
    homeLookedAt: lookedAt,
    homeSinceAt: lookedAt - HOUR,
  };
  vi.useFakeTimers();
  const view = render(StaticItemsHarness);
  await tick();

  expect(mocks.start).not.toHaveBeenCalled();
  await hover(view.getByRole("link", { name: "Home" }));

  const visit = { since: lookedAt, until: Date.now() };

  expect(mocks.start.mock.calls.map(([options]) => options)).toEqual(
    expect.arrayContaining([
      { queries: queries.home.sinceStatusChanges(visit), ttl: "2m" },
      { queries: queries.home.sinceAgentRuns(visit), ttl: "2m" },
      { queries: queries.home.riverItems(visit), ttl: "2m" },
      { queries: queries.home.aroundCircles(visit), ttl: "2m" },
      { queries: queries.activity.openRequestCount(), ttl: "2m" },
    ]),
  );
  expect(mocks.start.mock.calls.map(([options]) => options)).not.toContainEqual({
    queries: queries.home.riverItems({ since: lookedAt - HOUR }),
    ttl: "2m",
  });
});

test("warms the Activity list and its first item on Activity intent", async () => {
  const view = render(StaticItemsHarness);
  await tick();
  const mountedQueries = mocks.zeroQueries.length;

  expect(mocks.entryPrefetch).not.toHaveBeenCalled();
  await fireEvent(view.getByRole("link", { name: "Activity" }), new FocusEvent("focusin"));

  expect(mocks.zeroQueries.slice(mountedQueries).map((query) => query())).toContainEqual(
    getInitialActivityListQuery(),
  );
  expect(mocks.entryPrefetch).toHaveBeenCalledOnce();
  expect(mocks.start).not.toHaveBeenCalled();
});

test("warms what Settings paints first only while its link has intent", async () => {
  const view = render(StaticItemsHarness);
  await tick();
  const settings = view.getByRole("link", { name: "Settings" });

  expect(view.queryByTestId("prefetch-probe")).toBeNull();
  await fireEvent(settings, new FocusEvent("focusin"));
  expect(view.getByTestId("prefetch-probe")).toBeTruthy();
  await fireEvent(settings, new FocusEvent("focusout"));
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
});

test("Settings is a link to the settings route", async () => {
  const view = render(StaticItemsHarness);
  await tick();

  expect(view.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
  expect(view.queryByRole("button", { name: "Settings" })).toBeNull();
});

test("a plain click on Settings navigates in place and remembers where to return", async () => {
  const handledBeforeBrowser = await clickSettings();

  expect(handledBeforeBrowser).toHaveBeenCalledExactlyOnceWith(true);
  expect(goto).toHaveBeenCalledExactlyOnceWith("/settings", {
    state: { settingsReturnMeToUrl: "/agents" },
  });
});

test.each([
  ["the command key", { metaKey: true }],
  ["the control key", { ctrlKey: true }],
  ["the shift key", { shiftKey: true }],
  ["the option key", { altKey: true }],
  ["the middle button", { button: 1 }],
])("a click on Settings with %s is left to the browser", async (_label, init) => {
  const handledBeforeBrowser = await clickSettings(init);

  expect(handledBeforeBrowser).toHaveBeenCalledExactlyOnceWith(false);
  expect(goto).not.toHaveBeenCalled();
});

test.each([
  ["Home", "/"],
  ["Drafts", "/drafts"],
  ["Settings", "/settings"],
])("right-clicking %s offers to open it in a new tab without leaving", async (name, path) => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  onTestFinished(() => open.mockRestore());
  const view = render(StaticItemsHarness);
  await tick();

  await fireEvent.contextMenu(view.getByRole("link", { name }));
  const items = await view.findAllByRole("menuitem");

  expect(items.map((item) => item.textContent?.trim())).toEqual(["Open in new tab"]);

  await fireEvent.click(items[0] as HTMLElement);

  expect(open).toHaveBeenCalledExactlyOnceWith(
    new URL(path, window.location.origin),
    "_blank",
    "noopener",
  );
  expect(goto).not.toHaveBeenCalled();
});

test("keeps the open in new tab menu off tablets and phones", async () => {
  const matchMedia = vi.mocked(window.matchMedia);
  const desktop = matchMedia.getMockImplementation();
  onTestFinished(() => {
    if (desktop) matchMedia.mockImplementation(desktop);
  });
  matchMedia.mockImplementation((query: string) => ({
    matches: query.includes("max-width: 1023px"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  const view = render(StaticItemsHarness);
  await tick();

  await fireEvent.contextMenu(view.getByRole("link", { name: "Settings" }));
  await tick();

  expect(view.queryByRole("menu")).toBeNull();
  expect(view.queryByRole("menuitem", { name: "Open in new tab" })).toBeNull();
});
