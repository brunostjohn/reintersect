import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { CIRCLES_DISCOVER_PAGE_SIZE } from "@reintersect/zero";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stubPageRowsViewport } from "$lib/components/pageRows/testViewport";
import CirclesAllPlayground from "./CirclesAllPlayground.svelte";
import { STORY_CROWD_CIRCLE_COUNT } from "./circlesStoryFixtures";

const page = vi.hoisted(() => ({
  url: new URL("http://localhost/circles/all"),
  state: {},
  route: { id: "/(app)/circles/all" },
  params: {},
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn(), replaceState: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/prefetches/CircleIntentPrefetch.svelte", async () => ({
  default: (await import("$lib/prefetches/CircleIntentPrefetchProbe.test.svelte")).default,
}));

const renderView = async (props: ComponentProps<typeof CirclesAllPlayground> = {}) => {
  const view = render(CirclesAllPlayground, props);
  await tick();

  return view;
};

const sectionNames = (view: Awaited<ReturnType<typeof renderView>>) =>
  view.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent?.trim());

const mountedRows = (view: Awaited<ReturnType<typeof renderView>>) =>
  view.container.querySelectorAll("[data-circle-row]").length;

stubPageRowsViewport();

beforeEach(() => {
  page.url = new URL("http://localhost/circles/all");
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

test("groups circles into Needs you, Active, Quiet, External and Discover", async () => {
  const view = await renderView();

  expect(sectionNames(view)).toEqual([
    m.circles_all_section_needs_you(),
    m.circles_all_section_active(),
    m.circles_all_section_quiet(),
    m.connect_sidebar_section_external(),
    m.circles_all_section_discover(),
  ]);

  const needsYou = within(view.getByTestId("circlesSection-needsYou"));

  expect(
    needsYou.getByText(m.circles_all_reason_waiting({ title: "Pricing page sign-off" })),
  ).toBeTruthy();
  expect(needsYou.getByText(m.circles_all_reason_mentioned({ count: 1 }))).toBeTruthy();
  expect(view.getByText(m.circles_all_discover_people({ name: "Fabia", count: 2 }))).toBeTruthy();
  expect(view.getByRole("button", { name: m.circles_all_show_quiet({ count: 3 }) })).toBeTruthy();
});

test("shows only external circles for the external filter", async () => {
  page.url = new URL("http://localhost/circles/all?external=true");
  const view = await renderView();

  expect(sectionNames(view)).toEqual([m.connect_sidebar_section_external()]);
  expect(view.getByRole("heading", { level: 1 }).textContent).toContain(m.common_labels_circles());
  expect(
    view.getByRole("button", {
      name: m.circles_all_filter_trigger({ filter: m.connect_sidebar_section_external() }),
    }),
  ).toBeTruthy();
});

test("selects circles into the bulk bar", async () => {
  const view = await renderView();

  await fireEvent.click(view.getByTestId("circlesSelectToggle"));
  const [first] = view.getAllByRole("checkbox");

  if (first) await fireEvent.click(first);

  expect(view.getByTestId("circlesBulkBar").textContent).toContain(
    m.circles_all_selected({ count: 1 }),
  );
});

test("says when a search matches nothing", async () => {
  page.url = new URL("http://localhost/circles/all?q=astronomy");
  const view = await renderView();

  expect(view.getByText(m.circles_all_no_results({ query: "astronomy" }))).toBeTruthy();
});

test("renders the empty state", async () => {
  const view = await renderView({ state: "empty" });

  expect(view.getByText(m.circles_all_empty())).toBeTruthy();
});

test("mounts only a window of rows when there are hundreds of circles", async () => {
  const view = await renderView({ crowd: true });

  expect(mountedRows(view)).toBeGreaterThan(0);
  expect(mountedRows(view)).toBeLessThan(STORY_CROWD_CIRCLE_COUNT / 2);
  expect(view.getByRole("button", { name: m.circles_all_show_more() })).toBeTruthy();
});

test("previews five circles to discover from the first server page", async () => {
  const view = await renderView({ discoverCrowd: true });
  const discover = view.getByTestId("circlesSection-discover");

  expect(discover.querySelectorAll("[data-circle-row]")).toHaveLength(5);
  expect(within(discover).getByText(`${CIRCLES_DISCOVER_PAGE_SIZE - 1}+`)).toBeTruthy();
  expect(view.getByRole("button", { name: m.circles_all_show_more() })).toBeTruthy();
});

test("searches circles to discover on the server", async () => {
  page.url = new URL("http://localhost/circles/all?q=podcast");
  const view = await renderView();
  const discover = view.getByTestId("circlesSection-discover");

  expect(discover.querySelectorAll("[data-circle-row]")).toHaveLength(1);
  expect(within(discover).getByText("Podcast")).toBeTruthy();
});

test("keeps quiet rows unmounted until Quiet is shown", async () => {
  const view = await renderView();
  const quiet = view.getByTestId("circlesSection-quiet");

  expect(quiet.querySelectorAll("[data-circle-row]")).toHaveLength(0);

  await fireEvent.click(view.getByRole("button", { name: m.circles_all_show_quiet({ count: 3 }) }));

  await waitFor(() => expect(quiet.querySelectorAll("[data-circle-row]")).toHaveLength(3));
});

test("warms a circle's destination while its row has intent, and never while selecting", async () => {
  const view = await renderView();
  const rowLink = () => {
    const row = view.container.querySelector<HTMLElement>("[data-circle-row]");

    return { row, link: row?.querySelector<HTMLAnchorElement>("a[href]") };
  };
  const probes = () =>
    [...view.container.querySelectorAll<HTMLElement>("[data-circle-intent-prefetch]")].map(
      ({ dataset }) => ({ slug: dataset.circleIntentPrefetch, teamId: dataset.teamId }),
    );
  const { row, link } = rowLink();

  expect(probes()).toEqual([]);
  if (link) await fireEvent.focusIn(link);

  expect(probes()).toEqual([
    { slug: link?.getAttribute("href")?.split("/").at(-1), teamId: row?.dataset.circleRow },
  ]);

  if (link) await fireEvent.focusOut(link);
  expect(probes()).toEqual([]);

  await fireEvent.click(view.getByTestId("circlesSelectToggle"));
  const selecting = rowLink().link;

  if (selecting) await fireEvent.focusIn(selecting);
  expect(probes()).toEqual([]);
});
