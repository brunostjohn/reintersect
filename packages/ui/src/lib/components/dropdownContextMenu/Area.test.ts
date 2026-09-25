import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AreaTest from "./Area.test.svelte";

afterEach(cleanup);

describe("DropdownContextMenu.Area", () => {
  it("does not focus its passive wrapper while retaining focus for nested controls", () => {
    render(AreaTest);

    const passiveText = screen.getByText("Passive text");
    const passiveWrapper = passiveText.parentElement;
    expect(passiveWrapper).toBeInstanceOf(HTMLDivElement);
    expect(passiveWrapper?.getAttribute("tabindex")).toBeNull();

    const nestedEditor = screen.getByTestId("nested-editor");
    nestedEditor.focus();
    passiveWrapper?.focus();
    expect(document.activeElement).toBe(nestedEditor);

    const nestedButton = screen.getByRole("button", { name: "Nested button" });
    nestedButton.focus();
    expect(document.activeElement).toBe(nestedButton);

    const nestedLink = screen.getByRole("link", { name: "Nested link" });
    nestedLink.focus();
    expect(document.activeElement).toBe(nestedLink);
  });

  it("keeps context-menu invocation on the passive wrapper", async () => {
    render(AreaTest);

    await fireEvent.contextMenu(screen.getByText("Passive text"));

    expect(await screen.findByRole("menuitem", { name: "Passive action" })).toBeTruthy();
  });

  it("keeps forward tab navigation adjacent to a passive context-menu area", async () => {
    render(AreaTest);

    await fireEvent.contextMenu(screen.getByText("Passive text"));
    const passiveAction = await screen.findByRole("menuitem", { name: "Passive action" });
    const passiveWrapper = screen.getByText("Passive text").parentElement;
    expect(passiveWrapper?.getAttribute("tabindex")).toBe("-1");

    await fireEvent.keyDown(passiveAction, { key: "Tab" });

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId("nested-editor"));
      expect(screen.queryByRole("menuitem", { name: "Passive action" })).toBeNull();
      expect(passiveWrapper?.getAttribute("tabindex")).toBeNull();
    });
  });

  it("keeps backward tab navigation adjacent to a passive context-menu area", async () => {
    render(AreaTest);

    await fireEvent.contextMenu(screen.getByText("Passive text"));
    const passiveAction = await screen.findByRole("menuitem", { name: "Passive action" });

    await fireEvent.keyDown(passiveAction, { key: "Tab", shiftKey: true });

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId("before-passive-area"));
      expect(screen.queryByRole("menuitem", { name: "Passive action" })).toBeNull();
    });
  });

  it("preserves custom child control semantics and authored focusability", async () => {
    render(AreaTest);

    const customTrigger = screen.getByRole("button", { name: "Custom trigger" });
    expect(customTrigger.getAttribute("tabindex")).toBe("0");

    customTrigger.focus();
    expect(document.activeElement).toBe(customTrigger);

    await fireEvent.contextMenu(customTrigger);

    expect(await screen.findByRole("menuitem", { name: "Custom action" })).toBeTruthy();
  });
});
