import { expect } from "@playwright/test";
import { shortId, test } from "$e2e/fixtures";
import { openSettings, setProfileImage, setProfileNames } from "$e2e/fixtures/settings";

test.describe("Settings — Profile (first name, last name, profile image)", () => {
  test("user can update their first and last name", async ({ testUserPage: page, testUser }) => {
    const firstName = shortId();
    const lastName = shortId();
    await setProfileNames({ firstName, lastName, memberId: testUser.memberId, page });
  });

  test("user cannot set an empty first name", async ({ testUserPage: page, testUser }) => {
    const { firstName, lastName } = testUser;
    const { closeSettings } = await openSettings(page);

    const firstNameInput = page.getByLabel("First name", { exact: true });
    await expect(firstNameInput).toBeVisible();

    await firstNameInput.fill("");

    await expect(
      page.getByRole("alert").filter({ hasText: "Enter your first name." }),
    ).toBeVisible();

    await closeSettings();
    await expect(
      page.locator("[data-sidebar='footer'] p.text-sm.font-medium", {
        hasText: `${firstName} ${lastName}`,
      }),
    ).toBeVisible();
  });

  test("user cannot set an empty last name", async ({ testUserPage: page, testUser }) => {
    const { firstName, lastName } = testUser;
    const { closeSettings } = await openSettings(page);

    const lastNameInput = page.getByLabel("Last name", { exact: true });
    await expect(lastNameInput).toBeVisible();

    await lastNameInput.fill("");

    await expect(
      page.getByRole("alert").filter({ hasText: "Enter your last name." }),
    ).toBeVisible();

    await closeSettings();
    await expect(
      page.locator("[data-sidebar='footer'] p.text-sm.font-medium", {
        hasText: `${firstName} ${lastName}`,
      }),
    ).toBeVisible();
  });

  test("user can upload a profile image", async ({ testUserPage: page, testUser }) => {
    await setProfileImage({
      image: "e2e/assets/gooseProfile.png",
      memberId: testUser.memberId,
      page,
    });
  });

  test("profile image src changes after uploading a second time", async ({
    testUserPage: page,
    testUser,
  }) => {
    const options = {
      image: "e2e/assets/gooseProfile.png",
      memberId: testUser.memberId,
      page,
    };
    await setProfileImage(options);
    await setProfileImage(options);
  });
});
