import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ExternalCollapsiblePlayground from "./ExternalCollapsiblePlayground.svelte";

const connectFlag = vi.hoisted(() => ({ flagValue: true }));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {}, route: { id: null }, params: {} },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components/connect/useConnectFlag.svelte", () => ({
  useConnectFlag: () => connectFlag,
}));

const renderSection = async (props: ComponentProps<typeof ExternalCollapsiblePlayground>) => {
  const view = render(ExternalCollapsiblePlayground, props);
  await tick();

  return view;
};

const createRow = () => ({ name: m.connect_sidebar_create_external_title() });

beforeEach(() => {
  connectFlag.flagValue = true;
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
});

test("lists the seven most active external circles and links to the rest", async () => {
  const view = await renderSection({ state: "mixed", admin: true });

  expect(view.getByRole("link", { name: /Rocicorp/ }).textContent).toContain("Vendor: Rocicorp");
  expect(view.getByRole("link", { name: /Rocicorp/ }).textContent).toContain(
    m.connect_sidebar_connected_circle(),
  );
  expect(view.getByRole("link", { name: /Hooli community/ }).textContent).toContain(
    m.connect_sidebar_connected_circle(),
  );
  expect(view.getByRole("link", { name: /Acme/ })).toBeTruthy();
  expect(view.getByRole("link", { name: /Northwind launch/ })).toBeTruthy();
  expect(view.getByRole("link", { name: /Hooli support/ })).toBeTruthy();
  expect(view.getByRole("link", { name: /Launch partners/ })).toBeTruthy();
  expect(view.getByRole("link", { name: /Initech audit/ })).toBeTruthy();
  expect(view.queryByRole("link", { name: /Globex pilot/ })).toBeNull();
  expect(view.getByRole("link", { name: m.sidebar_circles_see_more() }).getAttribute("href")).toBe(
    "/circles/all?external=true",
  );
  expect(view.getByRole("button", createRow())).toBeTruthy();
});

test("shows exactly seven external circles without a See more row", async () => {
  const view = await renderSection({ state: "exactly-seven", admin: false });

  expect(view.getAllByRole("link")).toHaveLength(7);
  expect(view.getByRole("link", { name: /Hooli support/ })).toBeTruthy();
  expect(view.queryByRole("link", { name: m.sidebar_circles_see_more() })).toBeNull();
});

test("shows external pins first in pin order without using the seven active slots", async () => {
  const view = await renderSection({
    state: "mixed",
    pinned: ["team-globex", "team-launch"],
  });
  const links = view.getAllByTestId("circleButton");

  expect(links).toHaveLength(9);
  expect(links[0]?.textContent).toContain("Globex pilot");
  expect(links[1]?.textContent).toContain("Launch partners");
  expect(view.getAllByLabelText(m.circles_all_pinned())).toHaveLength(2);
  expect(view.getByRole("link", { name: /Hooli support/ })).toBeTruthy();
  expect(view.getByRole("link", { name: m.sidebar_circles_see_more() })).toBeTruthy();
});

test("keeps External visible with only pinned circles and no create permission", async () => {
  const view = await renderSection({
    state: "populated",
    pinned: ["team-rocicorp", "team-hooli-discord", "team-acme", "team-northwind"],
  });

  expect(view.getByRole("button", { name: m.connect_sidebar_section_external() })).toBeTruthy();
  expect(view.getAllByLabelText(m.circles_all_pinned())).toHaveLength(4);
  expect(view.getByRole("link", { name: /Rocicorp/ }).textContent).toContain(
    m.connect_sidebar_connected_circle(),
  );
  expect(view.queryByRole("link", { name: m.sidebar_circles_see_more() })).toBeNull();
  expect(view.queryByRole("button", createRow())).toBeNull();
});

test("keeps the section with only the create row before the first external circle", async () => {
  const view = await renderSection({ state: "empty", admin: true });

  expect(view.getByRole("button", { name: m.connect_sidebar_section_external() })).toBeTruthy();
  expect(view.queryAllByRole("link")).toHaveLength(0);
  expect(view.getByRole("button", createRow())).toBeTruthy();
});

test("hides the create row while the connect flag is off", async () => {
  connectFlag.flagValue = false;
  const view = await renderSection({ state: "populated", admin: true });

  expect(view.getByRole("link", { name: /Acme/ })).toBeTruthy();
  expect(view.queryByRole("button", createRow())).toBeNull();
});

test("hides the create row from members who cannot create circles", async () => {
  const view = await renderSection({ state: "populated", admin: false });

  expect(view.getByRole("link", { name: /Acme/ })).toBeTruthy();
  expect(view.queryByRole("button", createRow())).toBeNull();
});

test.each([
  { state: "empty", admin: false, flag: true },
  { state: "loading", admin: false, flag: true },
  { state: "empty", admin: true, flag: false },
] as const)(
  "renders no section for $state (admin=$admin, flag=$flag)",
  async ({ flag, ...props }) => {
    connectFlag.flagValue = flag;
    const view = await renderSection(props);

    expect(view.queryByRole("button", { name: m.connect_sidebar_section_external() })).toBeNull();
  },
);

test("keeps overflow accessible when the external pool is replaced while ranking is paused", async () => {
  const view = await renderSection({ state: "populated", admin: false });

  expect(view.getAllByTestId("circleButton")).toHaveLength(4);
  await view.rerender({ paused: true });
  await view.rerender({ state: "discord" });

  expect(view.getByRole("button", { name: m.connect_sidebar_section_external() })).toBeTruthy();
  expect(view.queryAllByTestId("circleButton")).toHaveLength(0);
  expect(view.getByRole("link", { name: m.sidebar_circles_see_more() })).toBeTruthy();

  await view.rerender({ paused: false });

  expect(view.getAllByTestId("circleButton")).toHaveLength(4);
  expect(view.queryByRole("link", { name: m.sidebar_circles_see_more() })).toBeNull();
});
