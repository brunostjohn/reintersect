import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import TeamWrapperPlayground from "./TeamWrapperPlayground.svelte";

const XL_QUERY = "min-width: 1280px";

const viewport = { wide: true };

vi.mock("$app/state", () => ({
  page: {
    route: { id: "/(app)/circles/[slug]" },
    url: new URL("https://app.test/circles/product"),
  },
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: viewport.wide && media.includes(XL_QUERY),
    media,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  viewport.wide = true;
});

test("renders a cached circle and its page before the detail query completes", () => {
  render(TeamWrapperPlayground, { state: "cached" });

  expect(screen.getByRole("heading", { name: "Product" })).toBeTruthy();
  expect(screen.getByText("Circle content")).toBeTruthy();
});

test("updates a cached circle when detail arrives", async () => {
  const { rerender } = render(TeamWrapperPlayground, { state: "cached" });

  expect(screen.getByRole("heading", { name: "Product" })).toBeTruthy();

  await rerender({ state: "populated" });

  expect(screen.getByRole("heading", { name: "Product updated" })).toBeTruthy();
});

test("animates later bookmark additions but not initial display or circle navigation", async () => {
  const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
  const animatedRows: Element[] = [];
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: function recordBookmarkAnimation(this: HTMLElement) {
      if (this.matches("[data-bookmark-row]")) animatedRows.push(this);
      return { cancel: () => undefined, finished: Promise.resolve() };
    },
  });

  try {
    const { rerender, container } = render(TeamWrapperPlayground, {
      state: "detail-incomplete",
    });

    await rerender({ state: "bookmarked" });

    expect(container.querySelector("[data-bookmark-row]")).not.toBeNull();
    expect(animatedRows).toHaveLength(0);

    await rerender({ state: "populated" });
    await rerender({ state: "bookmarked" });

    expect(animatedRows).toHaveLength(1);

    const sidebar = container.querySelector("aside");
    await rerender({ state: "bookmarked", circleSlug: "design" });

    expect(screen.getByRole("heading", { name: "Design updated" })).toBeTruthy();
    expect(container.querySelector("aside")).toBe(sidebar);
    expect(container.querySelector("[data-bookmark-row]")).not.toBeNull();
    expect(animatedRows).toHaveLength(1);
  } finally {
    if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
    else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});

test("shows known identities while marking the member list loading", async () => {
  const { rerender } = render(TeamWrapperPlayground, { state: "detail-incomplete" });
  const roster = screen.getByRole("list", { name: m.circles_sidebar_members_label() });

  expect(roster.getAttribute("aria-busy")).toBe("true");
  expect(within(roster).getByText("Story Member")).toBeTruthy();
  expect(within(roster).queryByText("Ada Lovelace")).toBeNull();

  await rerender({ state: "populated" });

  expect(roster.getAttribute("aria-busy")).toBe("false");
  expect(within(roster).getByText("Story Member")).toBeTruthy();
  expect(within(roster).getByText("Ada Lovelace")).toBeTruthy();
});

test("prefers complete circle data over the cached summary", () => {
  render(TeamWrapperPlayground, { state: "populated" });

  expect(screen.getByRole("heading", { name: "Product updated" })).toBeTruthy();
});

test("keeps a cached detail row visible when its query errors", () => {
  render(TeamWrapperPlayground, { state: "detail-error-with-data" });

  expect(screen.getByRole("heading", { name: "Product updated" })).toBeTruthy();
  expect(screen.queryByText(m.circles_load_failed())).toBeNull();
});

test("shows bookmarks on mobile", () => {
  render(TeamWrapperPlayground, { state: "bookmarked" });

  const bookmarks = screen.getByRole("navigation", { name: m.circles_bookmarks_list_label() });
  expect(within(bookmarks).getByRole("link", { name: "Reintersect" })).toBeTruthy();
});

test("shows a detail query failure instead of stale cached data", () => {
  render(TeamWrapperPlayground, { state: "error" });

  expect(screen.queryByRole("heading", { name: "Product" })).toBeNull();
  expect(screen.getByText(m.circles_load_failed())).toBeTruthy();
});

test("leaves the member sidebar unmounted below the xl breakpoint", () => {
  viewport.wide = false;

  const { container } = render(TeamWrapperPlayground, { state: "populated" });

  expect(container.querySelector("aside")).toBeNull();
  expect(screen.queryByRole("list", { name: m.circles_sidebar_members_label() })).toBeNull();
  expect(screen.getByRole("heading", { name: "Product updated" })).toBeTruthy();
});
