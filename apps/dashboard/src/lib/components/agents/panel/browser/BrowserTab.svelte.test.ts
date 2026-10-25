import type { BrowserTabRow, CodingPreviewRow } from "./types.ts";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BrowserTabHarness from "./BrowserTabHarness.test.svelte";

const HOSTNAME = "5173-main-acme-clx123abc456.previews.reintersect.com";

const ORIGIN = `https://${HOSTNAME}`;

const PREVIEW = {
  id: "preview-storefront",
  name: "Storefront",
  port: 5173,
  hostname: HOSTNAME,
  state: "Active",
  sandbox: { state: "Running" },
} as unknown as CodingPreviewRow;

const TAB: BrowserTabRow = {
  id: "tab-browser",
  targetId: PREVIEW.id,
  path: "/",
  title: "Storefront",
};

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.reintersect.com/agents") } }));

const rows = $state({ preview: PREVIEW });

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return [rows.preview];
    },
    complete: true,
    error: undefined,
  }),
  useZeroMutation: () => ({ mutate: vi.fn() }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const frame = () => {
  const element = document.querySelector("iframe");
  if (element === null) throw new Error("the preview frame is not mounted");

  return element;
};

const address = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Page address" });

const report = async (data: unknown, { origin = ORIGIN, source = frame().contentWindow } = {}) => {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source }));
  await tick();
};

const visit = (path: string, navigation = "push") => ({
  type: "reintersect:preview-location",
  path,
  navigation,
});

beforeEach(() => {
  cleanup();
  localStorage.clear();
  rows.preview = PREVIEW;
});

describe("BrowserTab navigation", () => {
  it("shows the page the app moved to and steps back and forward through it", async () => {
    render(BrowserTabHarness, { props: { tab: TAB } });
    await tick();
    const first = frame();

    await report(visit("/"));
    await report(visit("/settings?tab=team"));

    expect(address().value).toBe("/settings?tab=team");
    expect(frame()).toBe(first);
    expect(frame().src).toBe(`${ORIGIN}/`);
    expect(screen.getByRole("link", { name: "Open in new tab" }).getAttribute("href")).toBe(
      `${ORIGIN}/settings?tab=team`,
    );

    await fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(address().value).toBe("/");
    expect(frame()).not.toBe(first);
    expect(frame().src).toBe(`${ORIGIN}/`);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Back" }).disabled).toBe(true);

    await fireEvent.click(screen.getByRole("button", { name: "Forward" }));

    expect(frame().src).toBe(`${ORIGIN}/settings?tab=team`);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Forward" }).disabled).toBe(true);
  });

  it("ignores messages from anything but the preview frame", async () => {
    render(BrowserTabHarness, { props: { tab: TAB } });
    await tick();

    await report(visit("/elsewhere"), { origin: "https://evil.example" });
    await report(visit("/elsewhere"), { source: window });
    await report({ ...visit("//evil.example/path") });
    await report({ type: "something-else", path: "/elsewhere" });

    expect(address().value).toBe("/");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Back" }).disabled).toBe(true);
  });

  it("opens where the person left off when the tab mounts again", async () => {
    const first = render(BrowserTabHarness, { props: { tab: TAB } });
    await tick();

    await report(visit("/"));
    await report(visit("/orders/42"));
    first.unmount();

    render(BrowserTabHarness, { props: { tab: TAB } });
    await tick();

    expect(address().value).toBe("/orders/42");
    expect(frame().src).toBe(`${ORIGIN}/orders/42`);
  });

  it("comes back on the current page after the app restarts", async () => {
    render(BrowserTabHarness, { props: { tab: TAB } });
    await tick();

    await report(visit("/"));
    await report(visit("/orders/42"));
    rows.preview = { ...PREVIEW, state: "WaitingForServer" } as unknown as CodingPreviewRow;
    await tick();

    expect(document.querySelector("iframe")).toBeNull();

    rows.preview = PREVIEW;
    await tick();

    expect(frame().src).toBe(`${ORIGIN}/orders/42`);
    expect(address().value).toBe("/orders/42");
  });
});
