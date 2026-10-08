import { expect, type Locator, type Page } from "@playwright/test";
import { awaitServerMutations, seededTest as test } from "$e2e/fixtures";
import { AUSTIN_MEMBER_ID } from "$e2e/fixtures/virtualLists";

const favouritesGroup = (page: Page) => page.getByTestId("favouritesSidebar");

const favouriteRows = (page: Page) => favouritesGroup(page).locator("li[data-favourite-row]");

const chooseFromRowMenu = async (page: Page, row: Locator, itemName: string) => {
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: itemName, exact: true }).click();
  await awaitServerMutations(page);
};

test.describe("sidebar favourites", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("adds, reorders, and removes favourites from the row menus", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByTestId("circlesSidebar")).toBeVisible();
    await expect(favouritesGroup(page)).toBeHidden();

    const allHands = page.getByTestId("circlesSidebar").getByTestId("circleButton").filter({
      hasText: "All Hands",
    });
    const austin = page
      .getByTestId("peopleSidebar")
      .getByTestId("personButton")
      .and(page.locator(`[href="/people/${AUSTIN_MEMBER_ID}"]`));

    await expect(allHands).toBeVisible({ timeout: 15_000 });
    await chooseFromRowMenu(page, allHands, "Add to favorites");

    await expect(favouritesGroup(page)).toBeVisible();
    await expect(
      favouritesGroup(page).getByTestId("circleButton").filter({ hasText: "All Hands" }),
    ).toBeVisible();
    await expect(allHands).toBeVisible();

    await chooseFromRowMenu(page, austin, "Add to favorites");
    await expect(favouriteRows(page)).toHaveText([/All Hands/, /Austin Powers/]);

    const favouriteAustin = favouritesGroup(page)
      .getByTestId("personButton")
      .filter({ hasText: "Austin Powers" });

    await favouriteAustin.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Move down", exact: true })).toHaveAttribute(
      "data-disabled",
      "",
    );
    await page.getByRole("menuitem", { name: "Move up", exact: true }).click();
    await awaitServerMutations(page);
    await expect(favouriteRows(page)).toHaveText([/Austin Powers/, /All Hands/]);

    await chooseFromRowMenu(page, favouriteAustin, "Remove from favorites");
    await expect(favouriteRows(page)).toHaveText([/All Hands/]);

    await chooseFromRowMenu(page, allHands, "Remove from favorites");
    await expect(favouritesGroup(page)).toBeHidden();
    await expect(allHands).toBeVisible();
  });
});
