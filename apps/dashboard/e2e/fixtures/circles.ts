import type { TeamNotificationMode, TeamVisibility } from "@reintersect/database";
import type { TeamKind } from "@reintersect/database/generatedClient";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import {
  circleChatOnIn,
  circleHeader,
  expectCircleHeader,
  expectCircleOpen,
} from "$e2e/fixtures/circleSurface";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";

const CREATE_CIRCLE_EMOJI_CHOICES = [
  { native: "👍", search: "thumbs up" },
  { native: "🚀", search: "rocket" },
  { native: "🎉", search: "tada" },
  { native: "✨", search: "sparkles" },
  { native: "🔥", search: "fire" },
  { native: "💻", search: "laptop" },
] as const;

type CreateCircleEmojiChoice = (typeof CREATE_CIRCLE_EMOJI_CHOICES)[number];

export const waitForCircleSidebar = async (page: Page) => {
  await expect(page.getByTestId("circlesSidebar")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("circleSkeleton")).toHaveCount(0, { timeout: 30_000 });
};

export const openCreateCircleDialog = async (page: Page) => {
  const createFromSidebar = page.getByRole("button", { name: /Create new circle/i });
  const createFromEmpty = page.getByRole("button", { name: /^Create a circle$/i });

  await expect(createFromSidebar.or(createFromEmpty)).toBeVisible({ timeout: 30_000 });

  if (await createFromSidebar.isVisible()) {
    await createFromSidebar.click();
  } else {
    await createFromEmpty.click();
  }

  await page.getByRole("dialog", { name: /Create new circle/i }).waitFor();
};

interface FillCreateCircleDialogFieldsOptions {
  page: Page;
  name: string;
  explicitSlug?: string;
  emojiChoice?: CreateCircleEmojiChoice;
}

export const fillCreateCircleDialogFields = async ({
  page,
  name,
  explicitSlug,
  emojiChoice = CREATE_CIRCLE_EMOJI_CHOICES[
    Math.floor(Math.random() * CREATE_CIRCLE_EMOJI_CHOICES.length)
  ],
}: FillCreateCircleDialogFieldsOptions) => {
  const emoji = emojiChoice.native;

  const emojiPickerTrigger = page.getByRole("dialog").locator("form").getByRole("button").first();
  await expect(emojiPickerTrigger).toBeVisible();
  await emojiPickerTrigger.click();

  const searchInput = page.getByPlaceholder("Search for an emoji...");
  await expect(searchInput).toBeVisible();
  await searchInput.fill(emojiChoice.search);

  const emojiOption = page.getByRole("button", { name: emoji, exact: true }).first();
  await expect(emojiOption).toBeVisible();
  await emojiOption.click();

  await expect(emojiPickerTrigger).toHaveText(emoji);

  await page.locator("#name").fill(name);

  if (explicitSlug) {
    await page.locator("#slug input").fill(explicitSlug);
  }

  return { emoji };
};

interface ChooseCircleKindOptions {
  page: Page;
  kind: TeamKind;
}

const chooseCircleKind = async ({ page, kind }: ChooseCircleKindOptions) => {
  const choice = page.getByRole("dialog").locator(`#kind-${kind}`);

  if (!(await circleChatOnIn(page))) {
    if (kind !== "chat") throw new Error("The circle type choice needs circle chat on");

    await expect(choice).toHaveCount(0);
    return;
  }

  await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", "true");
};

interface MakeCircleThroughUIOptions {
  page: Page;
  circleNamePrefix?: string;
  explicitSlug?: string;
  kind?: TeamKind;
  visibility?: TeamVisibility;
}

export const makeCircleThroughUI = async ({
  page,
  circleNamePrefix = "E2E Circle",
  explicitSlug,
  kind = "chat",
  visibility = "private",
}: MakeCircleThroughUIOptions) => {
  const name = `${circleNamePrefix} ${shortId()}`;

  await openCreateCircleDialog(page);

  const { emoji } = await fillCreateCircleDialogFields({
    page,
    name,
    explicitSlug,
  });

  await chooseCircleKind({ page, kind });

  const visibilityChoice = page.getByRole("dialog").locator(`#${visibility}-r2h`);

  await visibilityChoice.click();
  await expect(visibilityChoice).toHaveAttribute("aria-checked", "true");

  await expect(page.getByRole("button", { name: /^Create$/ })).toBeEnabled();

  const previousUrl = page.url();
  await page.getByRole("button", { name: /^Create$/ }).click();

  if (explicitSlug) {
    await expect(page).toHaveURL(`/circles/${explicitSlug}`);
  } else {
    await expect(page).not.toHaveURL(previousUrl);
    await expect(page).toHaveURL(/\/circles\/[a-z0-9-]+/);
  }

  const slug = page.url().split("/circles/")[1]?.split("?")[0];

  if (!slug) {
    throw new Error(`Expected circle slug in URL, got ${page.url()}`);
  }

  if (explicitSlug) {
    expect(slug).toBe(explicitSlug);
  }

  await page.getByRole("dialog", { name: /Create new circle/i }).waitFor({ state: "hidden" });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const surface = await expectCircleOpen({ page, name, chatCircle: kind === "chat" });
  await expect(circleHeader(page, surface).getByText(emoji, { exact: true })).toBeVisible();

  const circleUrl = `circles/${slug}`;

  return {
    name,
    slug,
    emoji,
    kind,
    deleteCircle: () => deleteCircle({ page, name, slug, kind }),
    circleUrl,
  };
};

interface DeleteCircleOptions {
  page: Page;
  name: string;
  slug: string;
  kind?: TeamKind;
}

export const deleteCircle = async ({ page, name, slug, kind = "chat" }: DeleteCircleOptions) => {
  await page.goto(`/circles/${slug}`, { waitUntil: "load" });

  const surface = await expectCircleOpen({ page, name, chatCircle: kind === "chat" });

  await circleHeader(page, surface).getByRole("button", { name: "More circle actions" }).click();
  await page.getByRole("menuitem", { name: "Circle settings" }).click();
  await expect(page).toHaveURL(`/settings/circle/${slug}`);
  await expect(page.getByRole("navigation", { name: `${name} settings` })).toBeVisible({
    timeout: 30_000,
  });

  const deleteCircleButton = page.getByRole("button", { name: "Delete circle…" });
  await expect(deleteCircleButton).toBeVisible({ timeout: 30_000 });
  await deleteCircleButton.click();

  const deleteCircleConfirmButton = page.getByRole("button", { name: `Delete ${name}` });
  await expect(deleteCircleConfirmButton).toBeVisible();
  await expect(deleteCircleConfirmButton).toBeDisabled();
  await page.getByLabel("Circle name").fill(name);
  await expect(deleteCircleConfirmButton).toBeEnabled();
  await deleteCircleConfirmButton.click();

  await expect(page).toHaveURL("/");
};

interface UploadCircleBannerFromSettingsOptions {
  page: Page;
  name: string;
  slug: string;
}

export const uploadCircleBannerFromSettings = async ({
  page,
  slug,
}: UploadCircleBannerFromSettingsOptions) => {
  await page.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/settings/circle/${slug}/general`);

  const bannerUpload = page.getByRole("button", { name: "Upload a new banner image" });
  await expect(bannerUpload).toBeVisible();

  const fileChooserPromise = page.waitForEvent("filechooser");
  await bannerUpload.click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(resolve("e2e/assets/gooseProfile.png"));

  const cropButton = page.getByRole("button", { name: "Crop" });
  await expect(cropButton).toBeVisible();
  await cropButton.click();
  await expect(page.getByText("Banner updated")).toBeVisible();
  await expect(page).toHaveURL(`/settings/circle/${slug}/general`);
};

interface ExpectCircleMemberRoleOptions {
  page: Page;
  circleSlug: string;
  memberEmail: string;
  role: "admin" | "member";
}

export const expectCircleMemberRole = async ({
  page,
  circleSlug,
  memberEmail,
  role,
}: ExpectCircleMemberRoleOptions) => {
  const displayRole = role.charAt(0).toUpperCase() + role.slice(1);

  await page.goto(`/settings/circle/${circleSlug}/members`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/settings/circle/${circleSlug}/members`);

  const row = page.locator("[data-member-row]").filter({ hasText: memberEmail });
  await expect(row.getByText(displayRole, { exact: true }).filter({ visible: true })).toBeVisible();
};

interface SetCircleNotificationModeOptions {
  mode: TeamNotificationMode;
  page: Page;
  slug: string;
  kind?: TeamKind;
}

export const setCircleNotificationMode = async ({
  mode,
  page,
  slug,
  kind = "chat",
}: SetCircleNotificationModeOptions) => {
  await expect(page).toHaveURL(`/circles/${slug}`);

  const header = await expectCircleHeader({ page, chatCircle: kind === "chat" });

  await header.getByRole("button", { name: "Notification settings" }).click();
  const option = page.getByRole("menuitemradio", {
    name: new RegExp(`^${mode === "all" ? "All activity" : "Relevant activity"}`),
  });
  await expect(option).toBeVisible();

  if ((await option.getAttribute("aria-checked")) !== "true") {
    await option.click();
    await awaitServerMutations(page);
  }
};

interface LeaveCircleOptions {
  page: Page;
  slug: string;
  kind?: TeamKind;
}

export const leaveCircle = async ({ page, slug, kind = "chat" }: LeaveCircleOptions) => {
  await page.goto(`/circles/${slug}`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/circles/${slug}`);

  const team = await expectCircleHeader({ page, chatCircle: kind === "chat" });
  const moreActionsButton = team.getByRole("button", { name: "More circle actions" });
  await expect(moreActionsButton).toBeVisible();
  await moreActionsButton.click();

  const leaveMenuItem = page.getByRole("menuitem", { name: "Leave circle" });
  await expect(leaveMenuItem).toBeVisible();
  await leaveMenuItem.click();

  const dialog = page.getByRole("dialog", { name: "Leave this circle?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Leave Circle" }).click();

  await expect(page).toHaveURL("/", { timeout: 15_000 });
};

export const getCircleSidebarBadge = (page: Page, circleName: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByTestId("circleButton").filter({ hasText: circleName }) })
    .locator('[data-sidebar="menu-badge"]');

export const waitForCircleSidebarItem = async (page: Page, circleName: string) => {
  await waitForCircleSidebar(page);
  await expect(page.getByTestId("circleButton").filter({ hasText: circleName })).toBeVisible({
    timeout: 30_000,
  });
};
