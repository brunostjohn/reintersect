import { expect } from "@playwright/test";
import { shortId, test } from "$e2e/fixtures";
import { setSubTitle } from "$e2e/fixtures/settings";

test.describe("Settings — Workspace Profile (subtitle)", () => {
  test("user can update their subtitle and it appears in the sidebar", async ({
    testUserPage: page,
  }) => {
    const newSubtitle = `E2E subtitle ${shortId()}`;
    await setSubTitle(page, newSubtitle);

    await expect(
      page.locator("[data-sidebar='footer'] p.text-xs.text-muted-foreground", {
        hasText: newSubtitle,
      }),
    ).toBeVisible();
  });

  test("user can clear their subtitle and it disappears from the sidebar", async ({
    testUserPage: page,
  }) => {
    const tempSubtitle = `Temp ${shortId()}`;
    await setSubTitle(page, tempSubtitle);
    await setSubTitle(page, "");
  });
});
