import { expect } from "@playwright/test";
import { createCircle, test } from "$e2e/fixtures";

test("mobile settings restore scroll position after browser back and forward", async ({
  adminPage: page,
  workspaceActors,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/settings");

  const main = page.locator("#main-content");
  const members = main.getByRole("link", { name: "Members", exact: true });
  await members.scrollIntoViewIfNeeded();
  const scrollTop = await main.evaluate((element) => element.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);

  await members.click();
  await expect(page).toHaveURL("/settings/workspace/members");
  await expect(
    page.getByRole("button", {
      name: `View member details for ${workspaceActors.admin.name}`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(main).toHaveJSProperty("scrollTop", 0);

  await page.goBack();
  await expect(page).toHaveURL("/settings");
  await expect(members).toBeVisible();
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);

  await page.goForward();
  await expect(page).toHaveURL("/settings/workspace/members");
  await expect(
    page.getByRole("button", {
      name: `View member details for ${workspaceActors.admin.name}`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(main).toHaveJSProperty("scrollTop", 0);

  await page.goBack();
  await expect(page).toHaveURL("/settings");
  await expect(members).toBeVisible();
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);

  await members.click();
  await expect(page).toHaveURL("/settings/workspace/members");
  await page.getByRole("button", { name: "Back to settings" }).click();
  await expect(page).toHaveURL("/settings");
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);
});

test("mobile circle settings return to the scrolled overview", async ({
  adminPage: page,
  workspaceActors,
}) => {
  const circle = await createCircle({
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });

  try {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.goto(`/settings/circle/${circle.slug}`);

    const main = page.locator("#main-content");
    const navigation = page.getByRole("navigation", { name: `${circle.name} settings` });

    for (const [name, path] of [
      ["Notifications", "notifications"],
      ["Apps", "apps"],
    ]) {
      const link = navigation.getByRole("link", { name: new RegExp(name) });
      await main.evaluate((element) => element.scrollTo(0, 96));
      await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(40);
      await link.scrollIntoViewIfNeeded();
      const scrollTop = await main.evaluate((element) => element.scrollTop);
      expect(scrollTop).toBeGreaterThan(0);

      await link.click();
      await expect(page).toHaveURL(`/settings/circle/${circle.slug}/${path}`);
      await page.getByRole("button", { name: "Back to circle settings" }).click();
      await expect(page).toHaveURL(`/settings/circle/${circle.slug}`);
      await expect
        .poll(() => main.evaluate((element) => element.scrollTop))
        .toBeCloseTo(scrollTop, 0);
    }

    await page.goto(`/settings/circle/${circle.slug}/apps`);
    await page.getByRole("button", { name: "Back to circle settings" }).click();
    await expect(page).toHaveURL(`/settings/circle/${circle.slug}`);
  } finally {
    await circle.deleteCircle();
  }
});
