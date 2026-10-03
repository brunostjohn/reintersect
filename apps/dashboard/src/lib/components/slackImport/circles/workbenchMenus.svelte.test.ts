import { cleanup, fireEvent, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOMERS,
  ENGINEERING,
  menuPicker,
  mountWorkbench,
  nav,
  option,
  rowOf,
  stubRowViewport,
} from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const CHANNEL_ITEMS = ["Move to…", "Turn into one conversation", "Leave in Slack"];

const itemsOf = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent?.trim());

const heading = () => screen.getByRole("heading", { level: 2 });

const textOf = (node: Element | null) => node?.textContent?.replace(/\s+/g, " ").trim();

stubRowViewport();

afterEach(cleanup);

describe("CirclesWorkbench right-click menus", () => {
  it("opens a channel's menu on right-click with the same items as its ellipsis", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.contextMenu(rowOf("#deploys").getByText("#deploys"), {
      clientX: 120,
      clientY: 80,
    });

    const fromPointer = await screen.findByRole("menu", { name: "Options for #deploys" });

    expect(itemsOf(fromPointer)).toEqual(CHANNEL_ITEMS);
    await fireEvent.keyDown(fromPointer, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await fireEvent.click(screen.getByRole("button", { name: "Options for #deploys" }));

    expect(itemsOf(await screen.findByRole("menu", { name: "Options for #deploys" }))).toEqual(
      CHANNEL_ITEMS,
    );
  });

  it("keeps the row's hover look for as long as its menu is open", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    const row = rowOf("#deploys").getByText("#deploys").closest("[data-channel-menu]");

    expect(row?.hasAttribute("data-menu-open")).toBe(false);
    await fireEvent.click(screen.getByRole("button", { name: "Options for #deploys" }));

    const menu = await screen.findByRole("menu", { name: "Options for #deploys" });

    expect(row?.hasAttribute("data-menu-open")).toBe(true);
    await fireEvent.keyDown(menu, { key: "Escape" });
    await vi.waitFor(() => expect(row?.hasAttribute("data-menu-open")).toBe(false));
  });

  it("moves a channel from the Move to submenu and closes the menu", async () => {
    const { draft } = mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.contextMenu(rowOf("#deploys").getByText("#deploys"), {
      clientX: 120,
      clientY: 80,
    });
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Move to…" }));

    const picker = await menuPicker("Move #deploys to…");

    await fireEvent.click(picker.option(/Customers/));

    expect(draft.overview.channelsIn(CUSTOMERS.key).map(({ name }) => name)).toContain("deploys");
    expect(screen.getByRole("status").textContent).toBe("Moved #deploys to Customers.");
    await vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("opens the same menu from the keyboard with Shift+F10", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    const checkbox = screen.getByRole("checkbox", { name: "Select #incidents" });

    checkbox.focus();
    await fireEvent.keyDown(checkbox, { key: "F10", shiftKey: true });

    expect(itemsOf(await screen.findByRole("menu", { name: "Options for #incidents" }))).toEqual(
      CHANNEL_ITEMS,
    );
  });

  it("offers a circle's header actions on right-click in the left pane", async () => {
    const { draft } = mountWorkbench();

    await fireEvent.contextMenu(option(/Design/), { clientX: 40, clientY: 200 });

    const menu = await screen.findByRole("menu", { name: "Options for Design" });

    expect(itemsOf(menu)).toEqual(["Rename", "Merge into…", "Don't create"]);
    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Don't create" }));

    expect(draft.overview.createCount).toBe(2);
    expect(screen.getByRole("status").textContent).toBe("Design won't be created.");
  });

  it("merges from the circle menu's submenu and keeps that circle held meanwhile", async () => {
    const { draft } = mountWorkbench();

    await fireEvent.contextMenu(option(/Customers/), { clientX: 40, clientY: 120 });
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Merge into…" }));

    expect(option(/Customers/).hasAttribute("data-menu-open")).toBe(true);
    await fireEvent.click((await menuPicker("Merge Customers into…")).option(/Design/));

    expect(draft.overview.createCount).toBe(2);
    expect(screen.getByRole("status").textContent).toBe("Merged Customers into Design.");
  });

  it("renames from the circle menu by opening the circle and focusing its name", async () => {
    mountWorkbench();

    await fireEvent.contextMenu(option(/Customers/), { clientX: 40, clientY: 120 });
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));

    expect(option(/Customers/).getAttribute("aria-selected")).toBe("true");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Circle name" })),
    );
  });

  it("leaves General and the pinned entries to the browser's own menu", async () => {
    mountWorkbench();

    expect(await fireEvent.contextMenu(option(/General/))).toBe(true);
    expect(await fireEvent.contextMenu(option(/^Stays in Slack/))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("CirclesWorkbench circles made by hand", () => {
  const startNaming = async () => {
    await fireEvent.click(option(/^New circle/));

    return within(await screen.findByRole("dialog", { name: "New circle" })).getByRole("textbox", {
      name: "Name the new circle",
    });
  };

  it("names a new circle in a dialog, opens it and undoes it", async () => {
    const { draft } = mountWorkbench();
    const input = await startNaming();

    await vi.waitFor(() => expect(document.activeElement).toBe(input));
    expect(screen.getByRole("button", { name: "Create circle" })).toHaveProperty("disabled", true);

    await fireEvent.input(input, { target: { value: "Launch" } });
    await fireEvent.click(screen.getByRole("button", { name: "Create circle" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "New circle" })).toBeNull());
    expect(option(/Launch/).getAttribute("aria-selected")).toBe("true");
    expect(option(/Launch/).textContent).toContain("No channels yet");
    expect(screen.getByRole("button", { name: "Remove circle" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Merge into…" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Made Launch.");
    expect(draft.overview.createCount).toBe(3);
    await vi.waitFor(() => expect(document.activeElement).toBe(heading()));

    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Remove circle" }));

    expect(within(nav()).queryByRole("option", { name: /Launch/ })).toBeNull();
  });

  it("makes a private circle from the dialog, then makes it public again", async () => {
    const { draft } = mountWorkbench();
    const input = await startNaming();
    const dialog = within(screen.getByRole("dialog", { name: "New circle" }));

    expect(dialog.getByRole("radio", { name: "Public" }).getAttribute("aria-checked")).toBe("true");
    expect(dialog.getByRole("button", { name: "Choose an emoji" }).textContent?.trim()).toBe("💬");
    await fireEvent.click(dialog.getByRole("radio", { name: "Private" }));
    await fireEvent.input(input, { target: { value: "Board" } });
    await fireEvent.click(dialog.getByRole("button", { name: "Create circle" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "New circle" })).toBeNull());
    expect(draft.overview.circles.at(-1)).toMatchObject({
      name: "Board",
      emoji: "💬",
      visibility: "private",
      origin: "user",
    });
    expect(textOf(option(/Board/))).toBe("💬 Board No channels yet · Private");
    expect(textOf(heading().closest("header"))).toContain("No channels yet · Private");

    await fireEvent.click(screen.getByRole("button", { name: "Make public" }));

    expect(screen.getByRole("status").textContent).toBe("Board will be public.");
    expect(textOf(option(/Board/))).toBe("💬 Board No channels yet");
    expect(screen.getByRole("button", { name: "Make private" })).not.toBeNull();
  });

  it("offers the visibility switch in a hand-made circle's menu only", async () => {
    mountWorkbench();

    await fireEvent.input(await startNaming(), { target: { value: "Launch" } });
    await fireEvent.click(screen.getByRole("button", { name: "Create circle" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "New circle" })).toBeNull());
    await fireEvent.contextMenu(option(/Launch/), { clientX: 40, clientY: 200 });

    const menu = await screen.findByRole("menu", { name: "Options for Launch" });

    expect(itemsOf(menu)).toEqual(["Rename", "Make private", "Remove circle"]);
    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Make private" }));

    expect(screen.getByRole("status").textContent).toBe("Launch will be private.");
  });

  it("removes an empty circle from its empty state", async () => {
    mountWorkbench();

    await fireEvent.input(await startNaming(), { target: { value: "Launch" } });
    await fireEvent.click(screen.getByRole("button", { name: "Create circle" }));
    await fireEvent.click(screen.getByRole("button", { name: "Remove circle" }));

    expect(within(nav()).queryByRole("option", { name: /Launch/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Removed Launch.");
  });

  it("cancels the dialog and goes back to the list", async () => {
    const { draft } = mountWorkbench();

    await startNaming();
    await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "New circle" })).toBeNull());
    expect(draft.dirty).toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(nav()));
    expect(option(/^New circle/).getAttribute("data-active")).toBe("true");
  });
});
