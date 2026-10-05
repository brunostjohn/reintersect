import { getInitialNotificationsPageQuery } from "@reintersect/zero";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import AppPrefetches from "$lib/prefetches/AppPrefetches.svelte";
import StaticItemsHarness from "./StaticItemsHarness.test.svelte";

const mocks = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/agents"), state: {} } }));
vi.mock("$lib/hooks", () => ({
  useIdleArmed: () => ({ current: true }),
  useUnreadCounts: () => ({ notifications: 4 }),
  useFeatureFlag: () => ({ flagValue: false }),
  useOrgPermissions: () => ({ hasRole: () => false }),
}));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => ({ current: [{ id: "draft" }] }) }));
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

afterEach(cleanup);

test("does not preload the notification list globally", async () => {
  render(AppPrefetches);
  await tick();

  expect(mocks.start).not.toHaveBeenCalled();
});

test("warms only Home on hover and releases then rearms with a two-minute TTL", async () => {
  const view = render(StaticItemsHarness);
  await tick();
  const home = view.getByRole("link", { name: "Home" });
  const drafts = view.getByRole("link", { name: "Drafts" });

  expect(mocks.start).not.toHaveBeenCalled();
  await fireEvent(drafts, new Event("pointerenter"));
  expect(mocks.start).not.toHaveBeenCalled();
  await fireEvent(home, new Event("pointerenter"));
  expect(mocks.start).toHaveBeenCalledOnce();
  expect(mocks.start.mock.calls[0]?.[0]).toEqual({
    queries: getInitialNotificationsPageQuery(),
    ttl: "2m",
  });
  expect(home.getAttribute("href")).toBe("/");
  await fireEvent(home, new Event("pointerleave"));
  expect(mocks.stop).toHaveBeenCalledOnce();
  await fireEvent(home, new Event("pointerenter"));
  expect(mocks.start).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(mocks.stop).toHaveBeenCalledTimes(2);
});

test("keeps the notification preload through keyboard focus and ignores touch entry", async () => {
  const view = render(StaticItemsHarness);
  await tick();
  const home = view.getByRole("link", { name: "Home" });
  const touch = new Event("pointerenter");
  Object.defineProperty(touch, "pointerType", { value: "touch" });

  await fireEvent(home, touch);
  expect(mocks.start).not.toHaveBeenCalled();
  await fireEvent(home, new FocusEvent("focusin"));
  expect(mocks.start).toHaveBeenCalledOnce();
  await fireEvent(home, new Event("pointerleave"));
  expect(mocks.stop).not.toHaveBeenCalled();
  await fireEvent(home, new FocusEvent("focusout"));
  expect(mocks.stop).toHaveBeenCalledOnce();
});
