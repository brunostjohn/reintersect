import { test, expect } from "@playwright/test";

test.describe
  .serial("postflow", () => {
    const circle = "bruno-and-fabia";
    const postTitle = "Test Post";
    const postContent = "Test Content";

    test("can create a post", async ({ browser }) => {
      const title = postTitle + " " + browser.browserType().name();

      const adminContext = await browser.newContext({
        storageState: "e2e/.auth/admin.json",
      });
      const page = await adminContext.newPage();

      await page.goto("/");
      await expect(page).toHaveURL("/");

      await page.goto(`/circles/${circle}`);
      await expect(page).toHaveURL(`/circles/${circle}`);

      await expect(page.getByTestId("circleComposerButton")).toBeVisible();

      await page.getByTestId("circleComposerButton").click();

      // Wait for dialog to be visible, then target textboxes by position
      await page.getByRole("dialog").waitFor();
      const titleEditor = page.getByTestId("titleEditor").locator("[contenteditable]");
      const contentEditor = page.getByTestId("contentEditor").locator("[contenteditable]");

      const btn = await page.getByRole("button", { name: /^Start Conversation/ });

      await titleEditor.fill(title);
      expect(btn).toBeDisabled();
      await contentEditor.fill(postContent);
      expect(btn).toBeEnabled();

      await btn.click();

      await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

      await expect(page.getByTestId("postTitle").getByText(title)).toBeVisible();
      await expect(page.getByTestId("postContent").getByText(postContent)).toBeVisible();

      await adminContext.close();
    });

    test("post is visible to another user", async ({ browser }) => {
      const userContext = await browser.newContext({
        storageState: "e2e/.auth/user.json",
      });
      const page = await userContext.newPage();

      const title = postTitle + " " + browser.browserType().name();

      await page.goto(`/circles/${circle}`);
      await expect(page).toHaveURL(`/circles/${circle}`);

      await expect(page.getByText(title)).toBeVisible();

      await userContext.close();
    });

    test("admin can delete a post", async ({ browser }) => {
      const adminContext = await browser.newContext({
        storageState: "e2e/.auth/admin.json",
      });
      const page = await adminContext.newPage();

      const title = postTitle + " " + browser.browserType().name();

      await page.goto(`/circles/${circle}`);
      await expect(page).toHaveURL(`/circles/${circle}`);

      const postLinks = page.getByRole("link");
      const postLink = postLinks.filter({ hasText: title }).first();
      await expect(postLink).toBeVisible();

      await postLink.click();

      await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

      const postTitleOnPage = page.getByTestId("postTitle").getByText(title);
      await expect(postTitleOnPage).toBeVisible();

      await page.getByTestId("postActionsTrigger").click();

      await page.getByRole("menuitem", { name: /delete/i }).waitFor();
      await page.getByRole("menuitem", { name: /delete/i }).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/are you sure/i)).toBeVisible();

      const confirmDeleteButton = dialog.getByRole("button", { name: /^delete$/i });
      await confirmDeleteButton.click();

      await expect(page).toHaveURL(`/circles/${circle}`, { timeout: 10000 });
      await expect(page.getByText(title)).not.toBeVisible();

      await adminContext.close();
    });
  });
