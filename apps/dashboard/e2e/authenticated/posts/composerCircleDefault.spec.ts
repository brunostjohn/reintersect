import { expect, type Page } from "@playwright/test";
import { createCircle, test } from "$e2e/fixtures";

const DESKTOP_VIEWPORT = { height: 900, width: 1440 };
const MOBILE_VIEWPORT = { height: 844, width: 390 };

const clearComposerDraft = async (page: Page) => {
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("drafts::")) localStorage.removeItem(key);
    }
  });
};

const expectSelectedCircle = async (page: Page, circleName: string) => {
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Select conversation circle" }),
  ).toContainText(circleName);
};

const closeComposer = async (page: Page) => {
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Close composer" }).click();
  await expect(dialog).toBeHidden();
};

const passivelyCloseComposer = async (page: Page) => {
  const dialog = page.getByRole("dialog");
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

test("follows the route circle while blank and preserves a draft's circle", async ({
  adminPage,
  workspaceActors,
}) => {
  test.setTimeout(60_000);

  const firstCircle = await createCircle({
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });
  const secondCircle = await createCircle({
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });

  try {
    await clearComposerDraft(adminPage);
    await adminPage.goto(`/circles/${firstCircle.slug}`, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toContainText(firstCircle.name);

    await adminPage.getByRole("button", { name: /^New Conversation/ }).click();
    await expectSelectedCircle(adminPage, firstCircle.name);
    await closeComposer(adminPage);

    await navigateToCircle(adminPage, secondCircle);

    await adminPage.getByRole("button", { name: /^New Conversation/ }).click();
    await expectSelectedCircle(adminPage, secondCircle.name);
    const titleEditor = adminPage.getByRole("dialog").locator("[contenteditable]").first();
    await titleEditor.click();
    await adminPage.keyboard.type("Draft for the second circle");
    await passivelyCloseComposer(adminPage);

    await navigateToCircle(adminPage, firstCircle);

    await adminPage.getByRole("button", { name: /^New Conversation/ }).click();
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
      const closeComposerButton = adminPage.getByRole("button", { name: "Close composer" });
      if (await closeComposerButton.isVisible()) await closeComposer(adminPage);

      await adminPage.setViewportSize(DESKTOP_VIEWPORT);
      await secondCircle.deleteCircle();
      await firstCircle.deleteCircle();
    }
  }
});
