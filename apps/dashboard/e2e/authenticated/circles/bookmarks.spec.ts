import { expect, type Page } from "@playwright/test";
import { awaitServerMutations, createCircle, isolatedTest, type TestCircle } from "$e2e/fixtures";

interface BookmarkFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<BookmarkFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

const WIDE_VIEWPORT = { width: 1440, height: 960 } as const;
const NARROW_VIEWPORT = { width: 1024, height: 800 } as const;

const locateBookmarkList = (page: Page) => page.getByRole("list", { name: "Circle bookmarks" });

const locateBookmarksTitle = (page: Page) =>
  page.getByRole("paragraph").filter({ hasText: /^Bookmarks$/ });

const locateBookmarkChips = (page: Page) =>
  page.getByRole("navigation", { name: "Circle bookmarks" });

const openCircleActionsMenu = async (page: Page) => {
  await page.getByRole("button", { name: "More circle actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
};

const openRowMenu = async (page: Page, name: string) => {
  await locateBookmarkList(page)
    .getByRole("button", { name: `Actions for ${name}`, exact: true })
    .click();
  await expect(page.getByRole("menu")).toBeVisible();
};

const chooseRowAction = async (page: Page, name: string, action: string) => {
  await openRowMenu(page, name);
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};

const addGithubBookmarkFromCircleMenu = async (page: Page) => {
  await openCircleActionsMenu(page);
  await page.getByRole("menuitem", { name: "Add bookmark", exact: true }).click();

  const dialog = page.getByRole("alertdialog", { name: "Add a bookmark" });
  await expect(dialog).toBeVisible();

  const link = dialog.getByRole("textbox", { name: "Link" });
  await link.fill("github.com/reintersect/reintersect");
  await link.press("Tab");
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("github.com");

  await dialog.getByRole("button", { name: "Add bookmark", exact: true }).click();
  await expect(dialog).toBeHidden();

  const bookmark = locateBookmarkList(page).getByRole("link", { name: "github.com", exact: true });
  await expect(bookmark).toBeVisible();
  await expect(bookmark).toHaveAttribute("href", "https://github.com/reintersect/reintersect");
  await awaitServerMutations(page);
};

test.describe("Circle bookmarks", () => {
  test("an admin adds, organises and removes bookmarks", async ({ adminPage: page, circle }) => {
    await page.setViewportSize(WIDE_VIEWPORT);
    await circle.navigateTo({ page });

    const list = locateBookmarkList(page);

    await test.step("add a link from the circle menu", async () => {
      await expect(locateBookmarksTitle(page)).toHaveCount(0);
      await expect(list).toHaveCount(0);
      await addGithubBookmarkFromCircleMenu(page);
      await expect(locateBookmarksTitle(page)).toBeVisible();
    });

    const folder = (count: string) =>
      list.getByRole("button", { name: `Docs, ${count}`, exact: true });

    await test.step("add a link into a new folder from the sidebar", async () => {
      await list.getByRole("button", { name: "Add bookmark", exact: true }).click();

      const dialog = page.getByRole("alertdialog", { name: "Add a bookmark" });
      await expect(dialog).toBeVisible();

      const link = dialog.getByRole("textbox", { name: "Link" });
      await link.fill("https://reintersect.com/docs");
      await link.press("Tab");
      await dialog.getByRole("textbox", { name: "Name" }).fill("Handbook");

      await dialog.getByLabel("Folder").click();
      await page.getByRole("option", { name: "New folder…" }).click();
      await dialog.getByRole("textbox", { name: "Folder name" }).fill("Docs");

      await dialog.getByRole("button", { name: "Add bookmark", exact: true }).click();
      await expect(dialog).toBeHidden();

      await expect(folder("1 bookmark")).toHaveAttribute("aria-expanded", "false");
      await folder("1 bookmark").click();
      await expect(folder("1 bookmark")).toHaveAttribute("aria-expanded", "true");
      await expect(list.getByRole("link", { name: "Handbook", exact: true })).toBeVisible();
      await awaitServerMutations(page);
    });

    await test.step("rename, move into the folder and reorder", async () => {
      await chooseRowAction(page, "github.com", "Edit");

      const dialog = page.getByRole("alertdialog", { name: "Edit bookmark" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox", { name: "Name" }).fill("Repo");
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(list.getByRole("link", { name: "Repo", exact: true })).toBeVisible();

      await openRowMenu(page, "Repo");
      await page.getByRole("menuitem", { name: "Move to folder", exact: true }).click();
      await page.getByRole("menuitem", { name: "Docs", exact: true }).click();
      await expect(folder("2 bookmarks")).toBeVisible();
      await expect(list.getByRole("link")).toHaveText([/Handbook/, /Repo/]);

      await chooseRowAction(page, "Repo", "Move up");
      await expect(list.getByRole("link")).toHaveText([/Repo/, /Handbook/]);
      await awaitServerMutations(page);
    });

    await test.step("remove a link and delete the folder", async () => {
      await chooseRowAction(page, "Handbook", "Remove bookmark");
      await expect(list.getByRole("link", { name: "Handbook", exact: true })).toHaveCount(0);
      await expect(folder("1 bookmark")).toBeVisible();

      await chooseRowAction(page, "Docs", "Delete folder");

      const confirm = page.getByRole("alertdialog", { name: "Delete this folder?" });
      await expect(confirm).toBeVisible();
      await expect(confirm).toContainText("1 bookmark");
      await confirm.getByRole("button", { name: "Delete folder", exact: true }).click();

      await expect(list).toHaveCount(0);
      await expect(locateBookmarksTitle(page)).toHaveCount(0);
      await awaitServerMutations(page);
    });
  });

  test("a member sees bookmarks without management actions", async ({
    adminPage,
    circle,
    userPage,
  }) => {
    await adminPage.setViewportSize(WIDE_VIEWPORT);
    await circle.navigateTo({ page: adminPage });
    await addGithubBookmarkFromCircleMenu(adminPage);

    await userPage.setViewportSize(WIDE_VIEWPORT);
    await circle.navigateTo({ page: userPage });

    const list = locateBookmarkList(userPage);
    await expect(locateBookmarksTitle(userPage)).toBeVisible();
    await expect(list.getByRole("link", { name: "github.com", exact: true })).toBeVisible();
    await expect(list.getByRole("button", { name: "Add bookmark", exact: true })).toHaveCount(0);

    await openRowMenu(userPage, "github.com");
    await expect(userPage.getByRole("menuitem")).toHaveText([/Copy link/]);
    await userPage.keyboard.press("Escape");
    await expect(userPage.getByRole("menu")).toBeHidden();

    await openCircleActionsMenu(userPage);
    await expect(userPage.getByRole("menuitem", { name: "Add bookmark", exact: true })).toHaveCount(
      0,
    );
  });

  test("narrow layouts show bookmarks as chips under the circle header", async ({
    adminPage: page,
    circle,
  }) => {
    await page.setViewportSize(WIDE_VIEWPORT);
    await circle.navigateTo({ page });
    await addGithubBookmarkFromCircleMenu(page);

    await expect(locateBookmarkChips(page)).toBeHidden();

    await page.setViewportSize(NARROW_VIEWPORT);
    await expect(locateBookmarkList(page)).toBeHidden();

    const chip = locateBookmarkChips(page).getByRole("link", { name: "github.com", exact: true });
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute("href", "https://github.com/reintersect/reintersect");
  });
});
