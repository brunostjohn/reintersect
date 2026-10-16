import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import TeamsPlayground from "./TeamsPlayground.svelte";

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {}, route: { id: null }, params: {} },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/prefetches/CirclesAllPrefetch.svelte", async () => ({
  default: (await import("$lib/components/ui/sidebar/PrefetchProbe.test.svelte")).default,
}));

const renderSection = async (props: ComponentProps<typeof TeamsPlayground>) => {
  const view = render(TeamsPlayground, props);
  await tick();

  return view;
};

const circleLinks = (view: Awaited<ReturnType<typeof renderSection>>) =>
  view.getAllByTestId("circleButton").map((link) => link.textContent?.trim() ?? "");

const leadingNames = (links: ReadonlyArray<string>, names: ReadonlyArray<string>) =>
  names.map((name, index) => (links[index]?.includes(name) ? name : links[index]));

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
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("shows pins, seven Active circles led by what needs you, and See more", async () => {
  const view = await renderSection({ state: "capped" });
  const links = circleLinks(view);

  expect(leadingNames(links, ["Launch", "Design", "General", "Pricing", "Hiring"])).toEqual([
    "Launch",
    "Design",
    "General",
    "Pricing",
    "Hiring",
  ]);
  expect(links).toHaveLength(10);
  expect(view.getAllByLabelText(m.circles_all_pinned())).toHaveLength(3);
  expect(view.getByRole("link", { name: new RegExp(m.sidebar_circles_see_more()) })).toBeTruthy();
  expect(view.getByText(m.circles_sidebar_hidden_activity())).toBeTruthy();
});

test("warms All circles from the sidebar's circles only while See more has intent", async () => {
  const view = await renderSection({ state: "capped" });
  const seeMore = view.getByRole("link", { name: new RegExp(m.sidebar_circles_see_more()) });

  expect(view.queryByTestId("prefetch-probe")).toBeNull();
  await fireEvent(seeMore, new FocusEvent("focusin", { bubbles: true }));
  expect(Number(view.getByTestId("prefetch-probe").dataset.signals)).toBeGreaterThan(0);
  await fireEvent(seeMore, new FocusEvent("focusout", { bubbles: true }));
  expect(view.queryByTestId("prefetch-probe")).toBeNull();
});

test("lists every circle when they all fit", async () => {
  const view = await renderSection({ state: "fits" });

  expect(circleLinks(view)).toHaveLength(3);
  expect(view.queryByLabelText(m.circles_all_pinned())).toBeNull();
});

test("keeps only the pins when Active is hidden", async () => {
  const view = await renderSection({ state: "active-hidden" });

  const links = circleLinks(view);

  expect(leadingNames(links, ["Launch", "Design", "General"])).toEqual([
    "Launch",
    "Design",
    "General",
  ]);
  expect(links).toHaveLength(3);
});

test("does not show pinned external circles in Circles", async () => {
  const view = await renderSection({ state: "external-pinned" });

  expect(circleLinks(view)).toHaveLength(3);
  expect(view.getAllByLabelText(m.circles_all_pinned())).toHaveLength(3);
  expect(view.queryByRole("link", { name: /Partner/ })).toBeNull();
  expect(view.queryByTestId("allCirclesRow")).toBeNull();
});

test("keeps everyone's General above the open circles a new member can join", async () => {
  const view = await renderSection({ state: "new-member" });
  const links = circleLinks(view);

  expect(leadingNames(links, ["General", "Random", "Podcast"])).toEqual([
    "General",
    "Random",
    "Podcast",
  ]);
  expect(links).toHaveLength(7);
  expect(links.filter((link) => link.includes("Random"))).toHaveLength(1);
  expect(view.getAllByRole("button", { name: /^Join / })).toHaveLength(6);
  expect(
    view.queryByRole("button", { name: m.circles_sidebar_join_circle({ name: "General" }) }),
  ).toBeNull();
  expect(view.queryByLabelText(m.circles_all_pinned())).toBeNull();
});

test("hides See more when every circle is already shown", async () => {
  const view = await renderSection({ state: "fits" });

  expect(circleLinks(view)).toHaveLength(3);
  expect(view.queryByTestId("allCirclesRow")).toBeNull();
});
