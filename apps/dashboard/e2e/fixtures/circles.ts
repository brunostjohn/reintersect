import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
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
  await expect(page.getByTestId("circlesSidebar")).toBeVisible();
  await expect(page.getByTestId("circleSkeleton")).toHaveCount(0);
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

export const fillCreateCircleDialogFields = async ({
  page,
  name,
  explicitSlug,
  emojiChoice = CREATE_CIRCLE_EMOJI_CHOICES[
    Math.floor(Math.random() * CREATE_CIRCLE_EMOJI_CHOICES.length)
  ],
}: {
  page: Page;
  name: string;
  explicitSlug?: string;
  emojiChoice?: CreateCircleEmojiChoice;
}) => {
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

export const makeCircle = async ({
  page,
  circleNamePrefix = "E2E Circle",
  explicitSlug,
}: {
  page: Page;
  circleNamePrefix?: string;
  explicitSlug?: string;
}) => {
  const name = `${circleNamePrefix} ${shortId()}`;

  await openCreateCircleDialog(page);

  const { emoji } = await fillCreateCircleDialogFields({
    page,
    name,
    explicitSlug,
  });

  await expect(page.getByRole("button", { name: /^Create$/ })).toBeEnabled();

  await page.getByRole("button", { name: /^Create$/ }).click();

  await expect(page).toHaveURL(/\/circles\/[a-z0-9-]+/);

  const slug = page.url().split("/circles/")[1]?.split("?")[0];

  if (!slug) {
    throw new Error(`Expected circle slug in URL, got ${page.url()}`);
  }

  if (explicitSlug) {
    expect(slug).toBe(explicitSlug);
  }

  await page.getByRole("dialog", { name: /Create new circle/i }).waitFor({ state: "hidden" });

  await expect(page.locator("#team-wrapper").getByText(name, { exact: true })).toBeVisible();
  await expect(page.locator("#team-wrapper .text-7xl")).toHaveText(emoji);

  await page.waitForTimeout(1000);

  const circleUrl = `circles/${slug}`;

  return { name, slug, emoji, deleteCircle: () => deleteCircle({ page, name, slug }), circleUrl };
};

export const deleteCircle = async ({
  page,
  name,
  slug,
}: {
  page: Page;
  name: string;
  slug: string;
}) => {
  if (page.url() === `/circles/${slug}`) {
    await page.getByTestId("circleEditSettingsTrigger").click();
  } else {
    await page.goto(`/circles/${slug}?edit=true`, { waitUntil: "load" });
  }

  await expect(page.getByRole("dialog", { name: `${name} Settings` })).toBeVisible();

  const deleteCircleButton = page.getByRole("button", { name: /^Delete Circle$/ });
  await expect(deleteCircleButton).toBeVisible();
  await deleteCircleButton.click();

  const deleteCircleConfirmButton = page.getByRole("button", { name: `Delete ${name}` });
  await expect(deleteCircleConfirmButton).toBeVisible();
  await deleteCircleConfirmButton.click();

  await expect(page).toHaveURL("/");
};

export const uploadCircleBannerFromSettings = async ({
  page,
  name,
  slug,
}: {
  page: Page;
  name: string;
  slug: string;
}) => {
  await page.goto(`/circles/${slug}?edit=true&editPage=general`, { waitUntil: "load" });
  const settingsDialog = page.getByRole("dialog", { name: `${name} Settings` });
  await expect(settingsDialog).toBeVisible();

  const fileInput = settingsDialog.locator('input[type="file"][accept="image/*"]');
  await fileInput.setInputFiles(resolve("e2e/assets/gooseProfile.png"));

  const cropButton = page.getByRole("button", { name: "Crop" });
  await expect(cropButton).toBeVisible();
  await cropButton.click();

  await page.keyboard.press("Escape");
  await expect(settingsDialog).not.toBeVisible();
};

export const expectCircleMemberRole = async ({
  page,
  circleSlug,
  memberEmail,
  role,
}: {
  page: Page;
  circleSlug: string;
  memberEmail: string;
  role: "Admin" | "Member";
}) => {
  if (page.url().includes(`/circles/${circleSlug}`)) {
    await page.getByTestId("circleEditSettingsTrigger").click();
    await page.getByRole("button", { name: "Members" }).click();
  } else {
    await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, { waitUntil: "load" });
  }

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const row = dialog.getByRole("row").filter({ hasText: memberEmail });
  await expect(row.getByRole("cell").nth(2).locator("button").first()).toContainText(role);

  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
};

export const subscribeToCircle = async ({ page, slug }: { page: Page; slug: string }) => {
  await expect(page).toHaveURL(`/circles/${slug}`);
  const btn = page.getByRole("button", { name: "Subscribe to circle" });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.getByRole("button", { name: "Unsubscribe from circle" })).toBeVisible();

  // Wait for Zero to sync
  await page.waitForTimeout(1000);
};

export const unsubscribeFromCircle = async ({ page, slug }: { page: Page; slug: string }) => {
  await expect(page).toHaveURL(`/circles/${slug}`);
  const btn = page.getByRole("button", { name: "Unsubscribe from circle" });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.getByRole("button", { name: "Subscribe to circle" })).toBeVisible();

  // Wait for Zero to sync
  await page.waitForTimeout(1000);
};

export const getCircleSidebarBadge = (page: Page, circleName: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByTestId("circleButton").filter({ hasText: circleName }) })
    .locator('[data-sidebar="menu-badge"]');
