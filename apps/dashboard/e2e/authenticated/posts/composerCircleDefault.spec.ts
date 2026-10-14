import { expect, type Page } from "@playwright/test";
import { createCircle, openCircleComposer, test } from "$e2e/fixtures";
import { circleChatOnIn } from "$e2e/fixtures/circleSurface";

const DESKTOP_VIEWPORT = { height: 900, width: 1440 };
const MOBILE_VIEWPORT = { height: 844, width: 390 };

const PALETTE_QUERY = "New conversation";

const clearComposerDraft = async (page: Page) => {
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("drafts::")) localStorage.removeItem(key);
    }
  });
};

const composerDialog = (page: Page) =>
  page.getByRole("dialog", { name: "New conversation", exact: true });

const searchPalette = (page: Page) => page.getByRole("dialog", { name: "Search", exact: true });

const circlePicker = (page: Page) =>
  composerDialog(page).getByRole("button", { name: "Select conversation circle" });

const expectSelectedCircle = async (page: Page, circleName: string) => {
  await expect(circlePicker(page)).toContainText(circleName);
};

interface ExpectCircleChoicesOptions {
  page: Page;
  offered: string;
  leftOut: string;
}

const expectCircleChoices = async ({ page, offered, leftOut }: ExpectCircleChoicesOptions) => {
  await circlePicker(page).click();

  const offeredOption = page.getByRole("option").filter({ hasText: offered });
  await expect(offeredOption).toBeVisible();
  await expect(page.getByRole("option").filter({ hasText: leftOut })).toHaveCount(0);

  await offeredOption.click();
  await expect(page.getByRole("option")).toHaveCount(0);
};

const openComposerFromPalette = async (page: Page) => {
  await page.getByRole("button", { name: "Search", exact: true }).click();

  const palette = searchPalette(page);
  await palette.getByPlaceholder("Search or ask a question…").fill(PALETTE_QUERY);
  await palette
    .locator('[role="option"][data-result-kind="action"]')
    .filter({ hasText: PALETTE_QUERY })
    .click();
  await expect(palette).toBeHidden();
};

const closeComposer = async (page: Page) => {
  const dialog = composerDialog(page);
  await dialog.getByRole("button", { name: "Close composer" }).click();
  await expect(dialog).toBeHidden();
};

const closeComposerBackToPalette = async (page: Page) => {
  await closeComposer(page);

  const palette = searchPalette(page);
  await expect(palette).toBeVisible();
  await expect(palette.getByPlaceholder("Search or ask a question…")).toHaveValue(PALETTE_QUERY);
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(composerDialog(page)).toBeHidden();
};

const passivelyCloseComposer = async (page: Page) => {
  const dialog = composerDialog(page);
  await page.mouse.click(4, 4);
  await expect(dialog).toBeHidden();
};

const navigateToCircle = async (page: Page, circle: { name: string; slug: string }) => {
  const circleLink = page.getByRole("link", { name: circle.name }).first();
  await expect(circleLink).toBeVisible({ timeout: 30_000 });
  await circleLink.click();
  await expect(page).toHaveURL(`/circles/${circle.slug}`);
  await expect(page.locator("#team-wrapper")).toContainText(circle.name);
};

test("opens on the conversations-only circle it came from and preserves a draft's circle", async ({
  adminPage,
  workspaceActors,
}) => {
  test.setTimeout(60_000);

  const firstCircle = await createCircle({
    kind: "posts",
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });
  const secondCircle = await createCircle({
    kind: "posts",
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });
  const chatCircle = await createCircle({
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });

  try {
    await clearComposerDraft(adminPage);
    await adminPage.goto(`/circles/${firstCircle.slug}`, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toContainText(firstCircle.name);

    await openCircleComposer(adminPage);
    await expectSelectedCircle(adminPage, firstCircle.name);
    if (await circleChatOnIn(adminPage)) {
      await expectCircleChoices({
        page: adminPage,
        offered: firstCircle.name,
        leftOut: chatCircle.name,
      });
    }
    await closeComposer(adminPage);

    await openComposerFromPalette(adminPage);
    await expectSelectedCircle(adminPage, firstCircle.name);
    await closeComposerBackToPalette(adminPage);

    await navigateToCircle(adminPage, secondCircle);

    await openCircleComposer(adminPage);
    await expectSelectedCircle(adminPage, secondCircle.name);
    const titleEditor = composerDialog(adminPage).getByTestId("titleEditor").getByRole("textbox");
    await titleEditor.click();
    await adminPage.keyboard.type("Draft for the second circle");
    await passivelyCloseComposer(adminPage);

    await navigateToCircle(adminPage, firstCircle);

    await openCircleComposer(adminPage);
    await expectSelectedCircle(adminPage, secondCircle.name);
    await passivelyCloseComposer(adminPage);

    await clearComposerDraft(adminPage);
    await adminPage.setViewportSize(MOBILE_VIEWPORT);
    await adminPage.goto(`/circles/${secondCircle.slug}`, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toContainText(secondCircle.name);

    await adminPage.getByTestId("circleComposerButtonMobile").click();
    await expectSelectedCircle(adminPage, secondCircle.name);
  } finally {
    if (!adminPage.isClosed()) {
      const closeComposerButton = composerDialog(adminPage).getByRole("button", {
        name: "Close composer",
      });
      if (await closeComposerButton.isVisible()) await closeComposer(adminPage);

      await adminPage.setViewportSize(DESKTOP_VIEWPORT);
      await chatCircle.deleteCircle();
      await secondCircle.deleteCircle();
      await firstCircle.deleteCircle();
    }
  }
});
