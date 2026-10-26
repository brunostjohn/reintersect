import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ActionSheetTest from "./ActionSheet.test.svelte";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("767"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openSheet = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "More options" }));
  return screen.findByRole("dialog", { name: "Reply actions" });
};

describe("mobile action sheets", () => {
  it("opens the overflow as an accessible sheet with direct action buttons", async () => {
    render(ActionSheetTest);
    await openSheet();

    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete reply" })).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close actions" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Reply actions" }).classList.contains("sr-only"),
    ).toBe(true);
  });

  it("closes the menu state and executes the selected action once", async () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    render(ActionSheetTest, { onSelect, onOpenChange });
    await openSheet();

    await fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(onSelect).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.getByTestId("open-state").textContent).toBe("false"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps the sheet open for actions that opt out of closing", async () => {
    const onSelect = vi.fn();
    render(ActionSheetTest, { onSelect, closeOnSelect: false });
    await openSheet();

    await fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.getByTestId("open-state").textContent).toBe("true");
  });

  it("does not execute disabled actions", async () => {
    const onSelect = vi.fn();
    render(ActionSheetTest, { onSelect, disabled: true });
    await openSheet();

    const action = screen.getByRole("button", { name: "Copy link" });
    expect(action.hasAttribute("disabled")).toBe(true);
    action.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("dismisses with Escape and can reopen", async () => {
    render(ActionSheetTest);
    await openSheet();
    await fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "More options" })),
    );
    await openSheet();
    expect(screen.getByTestId("open-state").textContent).toBe("true");
  });

  it("opens nested choices in a dialog and returns to the sheet", async () => {
    const onSelect = vi.fn();
    render(ActionSheetTest, { onSelect });
    await openSheet();

    await fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(await screen.findByRole("dialog", { name: "Notifications" })).toBeTruthy();
    const relevant = screen.getByRole("radio", { name: "Relevant activity" });
    await fireEvent.click(relevant);

    expect(screen.getByRole("radio", { name: "Relevant activity" }).getAttribute("type")).toBe(
      "radio",
    );
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.getByRole("radio", { name: "Relevant activity", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Unavailable mode" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByTestId("open-state").textContent).toBe("true");
    expect(screen.queryByRole("menu")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Back to actions" }));
    expect(await screen.findByRole("dialog", { name: "Reply actions" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notifications" })).toBeNull());
  });

  it("uses the sheet for a context invocation too", async () => {
    render(ActionSheetTest);
    await fireEvent.contextMenu(screen.getByRole("button", { name: "More options" }));

    expect(await screen.findByRole("dialog", { name: "Reply actions" })).toBeTruthy();
    await fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("open-state").textContent).toBe("false"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await fireEvent.contextMenu(screen.getByRole("button", { name: "More options" }));
    expect(await screen.findByRole("dialog", { name: "Reply actions" })).toBeTruthy();
  });
});

it("finishes menu teardown before a deferred navigation action", async () => {
  const onSelect = vi.fn(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("open-state").textContent).toBe("false");
  });
  render(ActionSheetTest, { onSelect, deferSelectUntilClosed: true });
  await openSheet();
  await fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(onSelect).toHaveBeenCalledOnce());
});

it.each(["All activity", "Relevant activity"])(
  "closes every drawer when selecting %s",
  async (name) => {
    render(ActionSheetTest, { closeRadioOnSelect: true });
    await openSheet();
    await fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    await screen.findByRole("dialog", { name: "Notifications" });
    await fireEvent.click(screen.getByRole("radio", { name }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("open-state").textContent).toBe("false"));
  },
);

it("restores focus to the opener after an ordinary action", async () => {
  render(ActionSheetTest);
  await openSheet();
  const action = screen.getByRole("button", { name: "Copy link" });
  action.focus();
  await fireEvent.click(action);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "More options" })),
  );
});

it("restores focus to the opener after closing nested radio choices", async () => {
  render(ActionSheetTest, { closeRadioOnSelect: true });
  await openSheet();
  const submenu = screen.getByRole("button", { name: "Notifications" });

  submenu.focus();
  await fireEvent.click(submenu);
  const choice = await screen.findByRole("radio", { name: "Relevant activity" });
  choice.focus();
  await fireEvent.click(choice);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "More options" })),
  );
});

it("does not take focus back from a destination opened by the action", async () => {
  render(ActionSheetTest, { opensDialog: true });
  await openSheet();
  const action = screen.getByRole("button", { name: "Copy link" });
  action.focus();
  await fireEvent.click(action);
  await screen.findByRole("dialog", { name: "Destination" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Reply actions" })).toBeNull());
  await waitFor(() =>
    expect(
      screen.getByRole("dialog", { name: "Destination" }).contains(document.activeElement),
    ).toBe(true),
  );
});
