import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { clickEmojiPickerButton } from "$e2e/fixtures/emojiPicker";

const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\]/g;

const APP_STARTUP_TIMEOUT = 30_000;

const DRAG_GRIP_POINT = { x: 4, y: 4 } as const;

const HONEY_POT_CLEARING_POINT = { x: 0, y: 0 } as const;

const VISIBILITY_CHOICES = { public: "Public", private: "Private" } as const;

type WorkbenchDestination = "Worth a look" | "Conversations" | "Stays in Slack";

interface PickCircleOptions {
  readonly dialog: string;
  readonly circle: string;
}

interface MakeCircleOptions {
  readonly name: string;
  readonly emoji?: string;
  readonly visibility?: keyof typeof VISIBILITY_CHOICES;
}

interface PickerSubmenuOptions {
  readonly item: string;
  readonly picker: string;
}

interface SubmenuPickOptions extends PickerSubmenuOptions {
  readonly circle: string;
}

interface DragChannelOptions {
  readonly channel: string;
  readonly onto: Locator;
  readonly accepted: boolean;
}

const literal = (text: string) => text.replace(REGEXP_SPECIALS, "\\$&");

const pickerOption = (circle: string) => new RegExp(`^${literal(circle)}\\s*[\\d,]+ channels?`);

export const expectAppStarted = (page: Page) =>
  expect(page.getByTestId("app-startup")).toHaveCount(0, { timeout: APP_STARTUP_TIMEOUT });

export const circlesNav = (page: Page) =>
  page.getByRole("listbox", { name: "Where your channels go" });

export const circleOption = (page: Page, circle: string) =>
  circlesNav(page).getByRole("option", {
    name: new RegExp(
      `^${literal(circle)}\\s*(?:Always included\\s*)?(?:[\\d,]+ channels?|Not created|No channels yet)`,
    ),
  });

export const destinationOption = (page: Page, destination: WorkbenchDestination) =>
  circlesNav(page).getByRole("option", { name: new RegExp(`^${destination}\\s*[\\d,]+$`) });

export const holdingChannels = (count: number) =>
  new RegExp(`(?:^|\\D)${count} channels?(?:\\D|$)`);

export const holdingTotal = (count: number) => new RegExp(`(?:^|\\D)${count}$`);

export const channelList = (page: Page, label: string) =>
  page.getByRole("list", { name: label, exact: true });

export const channelRow = (page: Page, channel: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(`#${channel}`, { exact: true }) });

export const channelCheckbox = (page: Page, channel: string) =>
  page.getByRole("checkbox", { name: `Select #${channel}`, exact: true });

export const channelOptions = (page: Page, channel: string) =>
  page.getByRole("button", { name: `Options for #${channel}`, exact: true });

export const channelMenu = (page: Page, channel: string) =>
  page.getByRole("menu", { name: `Options for #${channel}`, exact: true });

export const bringBackButton = (page: Page, channel: string) =>
  page.getByRole("button", { name: `Bring back #${channel}`, exact: true });

export const channelSearch = (page: Page) =>
  page.getByRole("searchbox", { name: "Find a channel" });

export const summaryCount = (page: Page, count: string) =>
  page.getByRole("button", { name: new RegExp(`^${literal(count)}`) });

export const createCirclesButton = (page: Page, count: number) =>
  page.getByRole("button", {
    name: count === 1 ? "Create 1 circle" : `Create ${count} circles`,
    exact: true,
  });

export const workbenchNotice = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: text });

export const bulkBar = (page: Page) => page.getByRole("toolbar", { name: "Selected channels" });

export const undoToast = (page: Page, text: string) =>
  page
    .getByRole("region", { name: /^Notifications/ })
    .getByRole("listitem")
    .filter({ hasText: text });

export const chooseMenuItem = async (page: Page, item: string) => {
  await page.getByRole("menuitem", { name: item, exact: true }).click();
  await expect(page.getByRole("menu")).toBeHidden();
};

export const pickCircle = async (page: Page, { dialog, circle }: PickCircleOptions) => {
  const picker = page.getByRole("dialog", { name: dialog, exact: true });

  await picker.getByRole("option", { name: pickerOption(circle) }).click();
  await expect(picker).toBeHidden();
};

export const openPickerSubmenu = async (page: Page, { item, picker }: PickerSubmenuOptions) => {
  const search = page.getByRole("combobox", { name: picker, exact: true });

  await page.getByRole("menuitem", { name: item, exact: true }).click();
  await expect(search).toBeVisible();

  return page.getByRole("menu").filter({ has: search });
};

export const pickInSubmenu = async (submenu: Locator, circle: string) => {
  await submenu.getByRole("combobox").pressSequentially(circle);
  await submenu.getByRole("option", { name: pickerOption(circle) }).click();
  await expect(submenu.page().getByRole("menu")).toHaveCount(0);
};

export const pickFromSubmenu = async (page: Page, { circle, ...submenu }: SubmenuPickOptions) =>
  pickInSubmenu(await openPickerSubmenu(page, submenu), circle);

export const makeCircle = async (page: Page, { name, emoji, visibility }: MakeCircleOptions) => {
  const dialog = page.getByRole("dialog", { name: "New circle", exact: true });
  const naming = dialog.getByRole("textbox", { name: "Name the new circle", exact: true });
  const create = dialog.getByRole("button", { name: "Create circle", exact: true });

  await circlesNav(page).getByRole("option", { name: "New circle", exact: true }).click();
  await expect(naming).toBeFocused();
  await expect(create).toBeDisabled();
  await naming.fill(name);

  if (emoji !== undefined) {
    const emojiButton = dialog.getByRole("button", { name: "Choose an emoji", exact: true });

    await emojiButton.click();
    await clickEmojiPickerButton(page, emoji);
    await expect(emojiButton).toHaveText(emoji);
  }

  if (visibility !== undefined) {
    const choice = dialog
      .getByRole("radiogroup", { name: "Visibility", exact: true })
      .getByRole("radio", { name: VISIBILITY_CHOICES[visibility], exact: true });

    await choice.click();
    await expect(choice).toBeChecked();
  }

  await create.click();
  await expect(dialog).toBeHidden();
};

export const scrollToEndWithPage = (list: Locator) =>
  list.evaluate((node) => {
    const nearestScroller = (element: Element | null): Element => {
      if (element === null) return document.documentElement;

      return /auto|scroll/.test(getComputedStyle(element).overflowY)
        ? element
        : nearestScroller(element.parentElement);
    };
    const scroller = nearestScroller(node.parentElement);

    scroller.scrollTop = scroller.scrollHeight;

    return {
      scrollerHoldsPageTitle: scroller.contains(document.querySelector("h1")),
      scrolled: scroller.scrollTop > 0,
    };
  });

export const dragChannel = async (page: Page, { channel, onto, accepted }: DragChannelOptions) => {
  const row = channelRow(page, channel);
  const grip = row.getByText(`#${channel}`, { exact: true });

  await grip.hover({ position: DRAG_GRIP_POINT });
  await page.mouse.down();
  await grip.hover();
  await expect(row.locator("[data-dragging]")).toHaveCount(1);
  await onto.hover();
  await onto.hover();

  if (accepted) await expect(onto).toHaveAttribute("data-drop-target");
  else await expect(onto).not.toHaveAttribute("data-drop-target");

  await page.mouse.up();
  await expect(page.locator("[data-dragging]")).toHaveCount(0);
  await page.mouse.move(HONEY_POT_CLEARING_POINT.x, HONEY_POT_CLEARING_POINT.y);
};
