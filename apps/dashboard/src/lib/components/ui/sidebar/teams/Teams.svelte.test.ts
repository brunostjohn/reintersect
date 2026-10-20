import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import TeamsPlayground from "./TeamsPlayground.svelte";

const currentCircle = vi.hoisted(() => ({ slug: undefined as string | undefined }));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: {
    url: new URL("http://localhost/"),
    state: {},
    get route() {
      return { id: currentCircle.slug ? "/(app)/circles/[slug]" : null };
    },
    get params() {
      return { slug: currentCircle.slug };
    },
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components/ui/sidebar/sidebarRanking.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/ui/sidebar/sidebarRanking.svelte")>()),
  useSidebarRankingPaused: () => () => true,
}));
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
  currentCircle.slug = undefined;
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

test("shows pins, nine Active circles ordered by activity, and See more", async () => {
  const view = await renderSection({ state: "capped" });
  const links = circleLinks(view);

  expect(leadingNames(links, ["Launch", "Design", "General", "Board prep", "Growth"])).toEqual([
    "Launch",
    "Design",
    "General",
    "Board prep",
    "Growth",
  ]);
  expect(links).toHaveLength(12);
  expect(view.getAllByLabelText(m.circles_all_pinned())).toHaveLength(3);
  expect(view.getByRole("link", { name: new RegExp(m.sidebar_circles_see_more()) })).toBeTruthy();
  expect(view.queryByText(m.circles_sidebar_hidden_activity())).toBeNull();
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

test.each([undefined, "research"])(
  "hides and restores Active while paused, retaining current %s",
  async (slug) => {
    currentCircle.slug = slug;
    const view = await renderSection({ state: "capped" });
    const initial = circleLinks(view);
    const seeMore = view.getByRole("link", { name: new RegExp(m.sidebar_circles_see_more()) });

    await fireEvent.contextMenu(seeMore);
    const hide = await view.findByRole("menuitem", { name: m.circles_sidebar_hide_active() });
    await fireEvent.click(hide);
    await waitFor(() => expect(circleLinks(view)).toHaveLength(slug ? 4 : 3));
    if (slug) expect(view.getByRole("link", { name: /Research/ })).toBeTruthy();
    await waitFor(() => expect(view.queryByRole("menu")).toBeNull());

    await fireEvent.contextMenu(seeMore);
    const show = await view.findByRole("menuitem", { name: m.circles_sidebar_show_active() });
    await fireEvent.click(show);
    await waitFor(() => expect(circleLinks(view)).toEqual(initial));
  },
);
