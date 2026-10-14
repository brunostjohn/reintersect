import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures/users";

test("sidebar logout completes while another tab keeps Zero storage open", async ({
  testUser,
  testUserContext,
  testUserPage,
}) => {
  const pageErrors: string[] = [];
  testUserPage.on("pageerror", (error) => pageErrors.push(error.message));

  const blockingPage = await testUserContext.newPage();
  await blockingPage.goto("/", { waitUntil: "load" });
  await expect(blockingPage.getByTestId("circlesSidebar")).toBeVisible();

  await testUserPage
    .locator('[data-sidebar="footer"]')
    .getByRole("button", { name: `${testUser.firstName} ${testUser.lastName}` })
    .click();
  await testUserPage.getByRole("menuitem", { name: "Sign out", exact: true }).click();

  await expect(testUserPage).toHaveURL("/auth");
  await expect(testUserPage.getByText("Signed out!", { exact: true })).toBeVisible();
  await expect(testUserPage.getByText(/^Mutation failed:/)).toHaveCount(0);
  expect(pageErrors).toEqual([]);

  await blockingPage.close();
});
