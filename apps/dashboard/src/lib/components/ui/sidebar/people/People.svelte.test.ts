import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import PeoplePlayground from "./PeoplePlayground.svelte";

const mocks = vi.hoisted(() => ({ preloadRouteCode: vi.fn() }));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {}, route: { id: null }, params: {} },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/prefetches/routeCode", () => ({ preloadRouteCode: mocks.preloadRouteCode }));
vi.mock("$lib/prefetches/PeopleAllPrefetch.svelte", async () => ({
  default: (await import("$lib/components/ui/sidebar/PrefetchProbe.test.svelte")).default,
}));
vi.mock("$lib/prefetches/SettingsPrefetch.svelte", async () => ({
  default: (await import("$lib/components/ui/sidebar/PrefetchProbe.test.svelte")).default,
}));

const renderSection = async () => {
  const view = render(PeoplePlayground, { state: "populated", admin: true });
  await tick();

  return view;
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class IntersectionObserverStub {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  mocks.preloadRouteCode.mockClear();
});

test("warms All people only while See more has intent", async () => {
  const view = await renderSection();
  const seeMore = view.getByRole("link", { name: new RegExp(m.sidebar_people_see_more()) });

  expect(view.queryByTestId("prefetch-probe")).toBeNull();
  await fireEvent(seeMore, new FocusEvent("focusin", { bubbles: true }));
  expect(view.getByTestId("prefetch-probe")).toBeTruthy();
  await fireEvent(seeMore, new FocusEvent("focusout", { bubbles: true }));
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
});

test("waits for the pointer to rest on See more before warming All people", async () => {
  vi.useFakeTimers();
  const view = await renderSection();
  const seeMore = view.getByRole("link", { name: new RegExp(m.sidebar_people_see_more()) });
  const move = new Event("pointermove");
  Object.defineProperty(move, "movementX", { value: 3 });

  await fireEvent(seeMore, move);
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();
  expect(view.getByTestId("prefetch-probe")).toBeTruthy();
  await fireEvent(seeMore, new Event("pointerleave"));
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
});

test("warms the invites page and its code once the invite row has intent", async () => {
  const view = await renderSection();
  const invite = view.getByRole("button", { name: m.sidebar_people_invite_new_person() });

  expect(mocks.preloadRouteCode).not.toHaveBeenCalled();
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
  await fireEvent(invite, new FocusEvent("focusin", { bubbles: true }));

  expect(mocks.preloadRouteCode).toHaveBeenCalledExactlyOnceWith({
    route: "/settings/workspace/members",
    href: "/settings/workspace/members",
  });
  expect(view.getByTestId("prefetch-probe")).toBeTruthy();
});

test("hides See more when every teammate is already shown", async () => {
  const view = render(PeoplePlayground, { state: "small", admin: true });
  await tick();

  expect(view.container.querySelectorAll("[data-sidebar-activity^='person:']")).toHaveLength(3);
  expect(view.queryByTestId("allPeopleRow")).toBeNull();
});
