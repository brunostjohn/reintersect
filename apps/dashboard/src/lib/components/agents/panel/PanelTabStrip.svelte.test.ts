import type { ConversationPanelState } from "./panelState.svelte";
import type { PanelDragPreview, PanelTabRow } from "./types.ts";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { moveIntent } from "$lib/dnd/sortable";
import PanelTabStripHarness from "./PanelTabStripHarness.test.svelte";
import { MENU_PANEL_TAB_KIND_LIST } from "./tabKinds.ts";

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const row = (id: string, title: string, position: string) =>
  ({
    id,
    title,
    position,
    kind: "terminal",
    conversationId: "conversation-test",
    memberId: "member-test",
    createdAt: 0,
    updatedAt: 0,
  }) as PanelTabRow;

const TABS = [
  row("tab-one", "Terminal", "a1"),
  row("tab-two", "Terminal 2", "a2"),
  row("tab-three", "Build", "a3"),
];

const fakePanel = () => ({
  tabs: TABS,
  tabsState: "ready" as const,
  activeTabId: "tab-one",
  focusSignal: 0,
  menuKinds: MENU_PANEL_TAB_KIND_LIST,
  canAdd: () => true,
  isTabBusy: (id: string) => id === "tab-three",
  activate: vi.fn(),
  requestFocus: vi.fn(),
  closeTab: vi.fn(),
  closeOthers: vi.fn(),
  renameTab: vi.fn(),
  reorder: vi.fn(),
  addTab: vi.fn(),
  move: vi.fn(),
  canMove: (id: string, direction: "left" | "right") =>
    moveIntent({ items: TABS, id, direction: direction === "left" ? "before" : "after" }) !== null,
});

const renderStrip = (preview?: PanelDragPreview) => {
  const panel = fakePanel();

  render(PanelTabStripHarness, {
    props: { panel: panel as unknown as ConversationPanelState, preview },
  });

  return panel;
};

const tab = (name: string) => screen.getByRole("tab", { name });

beforeEach(() => {
  cleanup();
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  Element.prototype.scrollTo = vi.fn();
});

describe("PanelTabStrip", () => {
  it("renders a labelled tablist with one roving tab stop", () => {
    renderStrip();

    expect(screen.getByRole("tablist", { name: "Panel tabs" })).toBeTruthy();
    expect(tab("Terminal").getAttribute("aria-selected")).toBe("true");
    expect(tab("Terminal").tabIndex).toBe(0);
    expect(tab("Terminal 2").tabIndex).toBe(-1);
  });

  it("moves focus and activation with the arrow, Home and End keys", async () => {
    const panel = renderStrip();

    await fireEvent.keyDown(tab("Terminal"), { key: "ArrowRight" });

    expect(panel.activate).toHaveBeenLastCalledWith("tab-two");
    expect(document.activeElement).toBe(tab("Terminal 2"));

    await fireEvent.keyDown(tab("Terminal 2"), { key: "End" });

    expect(panel.activate).toHaveBeenLastCalledWith("tab-three");
    expect(document.activeElement).toBe(tab("Build"));

    await fireEvent.keyDown(tab("Build"), { key: "ArrowRight" });

    expect(panel.activate).toHaveBeenLastCalledWith("tab-one");

    await fireEvent.keyDown(tab("Terminal"), { key: "ArrowLeft" });

    expect(panel.activate).toHaveBeenLastCalledWith("tab-three");

    await fireEvent.keyDown(tab("Build"), { key: "Home" });

    expect(panel.activate).toHaveBeenLastCalledWith("tab-one");
  });

  it("closes the focused tab with Delete", async () => {
    const panel = renderStrip();

    await fireEvent.keyDown(tab("Terminal 2"), { key: "Delete" });

    expect(panel.closeTab).toHaveBeenCalledExactlyOnceWith("tab-two");
  });

  it("closes a tab on middle click", async () => {
    const panel = renderStrip();

    await fireEvent(tab("Build"), new MouseEvent("auxclick", { bubbles: true, button: 1 }));

    expect(panel.closeTab).toHaveBeenCalledExactlyOnceWith("tab-three");
  });

  it("activates a tab on click and hands focus to its content", async () => {
    const panel = renderStrip();

    await fireEvent.click(tab("Build"));

    expect(panel.activate).toHaveBeenCalledWith("tab-three");
    expect(panel.requestFocus).toHaveBeenCalledOnce();
  });

  it("renames a tab through F2", async () => {
    const panel = renderStrip();

    await fireEvent.keyDown(tab("Terminal 2"), { key: "F2" });

    const input = screen.getByRole("textbox", { name: "Tab title" }) as HTMLInputElement;

    expect(input.value).toBe("Terminal 2");

    await fireEvent.input(input, { target: { value: "Logs" } });
    await fireEvent.keyDown(input, { key: "Enter" });

    expect(panel.renameTab).toHaveBeenCalledExactlyOnceWith("tab-two", "Logs");
  });

  it("renders the drag preview order with the dragged tab as a placeholder", () => {
    renderStrip({ draggedId: "tab-one", targetId: "tab-three", edge: "left" });

    const tabs = screen.getAllByRole("tab");

    expect(tabs.map((element) => element.dataset.tabId)).toStrictEqual([
      "tab-two",
      "tab-one",
      "tab-three",
    ]);
    expect(tab("Terminal").hasAttribute("data-drag-placeholder")).toBe(true);
    expect(tab("Build").hasAttribute("data-drag-placeholder")).toBe(false);
  });

  it("shows a spinner in place of the icon while a tab is busy", () => {
    renderStrip();

    expect(tab("Build").querySelector(".animate-spin")).not.toBeNull();
    expect(tab("Terminal").querySelector(".animate-spin")).toBeNull();
  });

  it("keeps the spinner off the drag placeholder", () => {
    renderStrip({ draggedId: "tab-three", targetId: "tab-one", edge: "left" });

    expect(tab("Build").hasAttribute("data-drag-placeholder")).toBe(true);
    expect(tab("Build").querySelector(".animate-spin")).toBeNull();
  });
});

describe("PanelTabMenuItems", () => {
  const renderMenu = (target: PanelTabRow) => {
    const panel = fakePanel();

    render(PanelTabStripHarness, {
      props: { panel: panel as unknown as ConversationPanelState, menuFor: target },
    });

    return panel;
  };

  it("disables Move left on the first tab", async () => {
    const panel = renderMenu(TABS[0]);

    const left = await screen.findByRole("menuitem", { name: "Move left" });
    const right = screen.getByRole("menuitem", { name: "Move right" });

    expect(left.hasAttribute("data-disabled")).toBe(true);
    expect(right.hasAttribute("data-disabled")).toBe(false);

    await fireEvent.click(right);

    expect(panel.move).toHaveBeenCalledWith("tab-one", "right");
  });

  it("disables Move right on the last tab", async () => {
    renderMenu(TABS[2]);

    expect(
      (await screen.findByRole("menuitem", { name: "Move right" })).hasAttribute("data-disabled"),
    ).toBe(true);
    expect(screen.getByRole("menuitem", { name: "Move left" }).hasAttribute("data-disabled")).toBe(
      false,
    );
  });

  it("closes the tab or every other tab", async () => {
    const panel = renderMenu(TABS[1]);

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Close others" }));

    expect(panel.closeOthers).toHaveBeenCalledWith("tab-two");
  });
});
