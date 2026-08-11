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

    const firstNameInput = page.getByLabel("First Name");
    await expect(firstNameInput).toBeVisible();

    await firstNameInput.fill("");
    await firstNameInput.dispatchEvent("input");

    // Field error must appear; the input value must not have been saved
    await expect(page.locator("[data-fs-field-error]").first()).toBeVisible();

    // The profile names should not have changed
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

    const lastNameInput = page.getByLabel("Last Name");
    await expect(lastNameInput).toBeVisible();

    await lastNameInput.fill("");
    await lastNameInput.dispatchEvent("input");

    // Field error must appear; the input value must not have been saved
    await expect(page.locator("[data-fs-field-error]").first()).toBeVisible();

    // The profile names should not have changed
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
