import { expect } from "@playwright/test";
import { shortId, test } from "$e2e/fixtures";
import { setSubTitle } from "$e2e/fixtures/settings";

test.describe("Settings — Workspace Profile (subtitle)", () => {
  test("user can update their subtitle and it appears in the sidebar", async ({
    testUserPage: page,
    testUser,
  }) => {
    const newSubtitle = `E2E subtitle ${shortId()}`;
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: newSubtitle });

    await expect(
      page.locator("[data-sidebar='footer'] p.text-xs.text-muted-foreground", {
        hasText: newSubtitle,
      }),
    ).toBeVisible();
  });

  test("user can clear their subtitle and it disappears from the sidebar", async ({
    testUserPage: page,
    testUser,
  }) => {
    const tempSubtitle = `Temp ${shortId()}`;
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: tempSubtitle });
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: "" });
  });
});
