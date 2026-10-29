import type { PanelTabRow } from "./types.ts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConversationPanelDrawerHarness from "./ConversationPanelDrawerHarness.test.svelte";

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const TAB = {
  id: "tab-one",
  title: "Terminal",
  position: "a1",
  kind: "terminal",
  conversationId: "conversation-test",
  memberId: "member-test",
  createdAt: 0,
  updatedAt: 0,
} as PanelTabRow;

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

beforeEach(() => {
  cleanup();
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  Element.prototype.scrollTo = vi.fn();
});

describe("ConversationPanelDrawer", () => {
  it("keeps each tab's DOM alive across closing and reopening the drawer", async () => {
    render(ConversationPanelDrawerHarness, { props: { tabs: [TAB] } });
    await settle();

    const probe = screen.getByTestId("probe-tab-one");

    expect(screen.getByRole("dialog").contains(probe)).toBe(true);
    expect(probe.dataset.active).toBe("true");

    await fireEvent.click(screen.getByTestId("toggle"));
    await settle();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(probe.isConnected).toBe(true);
    expect(screen.getByTestId("probe-tab-one")).toBe(probe);
    expect(probe.dataset.active).toBe("false");

    await fireEvent.click(screen.getByTestId("toggle"));
    await settle();

    expect(screen.getByRole("dialog").contains(probe)).toBe(true);
    expect(probe.dataset.active).toBe("true");
  });

  it("drops the tab strip while the panel has no tabs", async () => {
    render(ConversationPanelDrawerHarness, { props: { tabs: [] } });
    await settle();

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("button", { name: /^Terminal/ })).toBeTruthy();
  });

  it("takes the empty tab host out of the way so the new-tab choices receive taps", async () => {
    render(ConversationPanelDrawerHarness, { props: { tabs: [] } });
    await settle();

    const host = screen.getByRole("dialog").querySelector<HTMLElement>("[data-panel-tab-host]");

    expect(host?.classList.contains("hidden")).toBe(true);
  });

  it("shows the tab host once a tab exists", async () => {
    render(ConversationPanelDrawerHarness, { props: { tabs: [TAB] } });
    await settle();

    const host = screen.getByRole("dialog").querySelector<HTMLElement>("[data-panel-tab-host]");

    expect(host?.classList.contains("hidden")).toBe(false);
  });

  it("keeps the tab strip once a tab exists", async () => {
    render(ConversationPanelDrawerHarness, { props: { tabs: [TAB] } });
    await settle();

    expect(screen.getByRole("tablist", { name: "Panel tabs" })).toBeTruthy();
  });
});
