import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  attachFile,
  deleteCircle,
  fillEditor,
  getDownloadLinkShareIds,
  makeCircle,
  shortId,
  test,
  testFilePath,
} from "$e2e/fixtures";

test.describe("File download links", () => {
  test.describe.configure({ mode: "serial" });

  let circle = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage }) => {
    ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circle });
  });

  const createPostWithFile = async (page: Page) => {
    await page.goto(`/circles/${circle}`, { waitUntil: "load" });

    await expect(page.getByTestId("circleComposerButton")).toBeVisible();
    await page.getByTestId("circleComposerButton").click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();

    const title = `Download Link ${shortId()}`;
    await fillEditor({ locator: page.getByTestId("titleEditor"), text: title });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page, filePath: testFilePath, attachButton });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));
    await expect(page.getByText("test-file.txt")).toBeVisible();

    const postId = new URL(page.url()).pathname.split("/").at(-1);
    expect(postId).toBeDefined();

    const deletePost = async () => {
      await page.goto(`/circles/${circle}/conversation/${postId}`, { waitUntil: "load" });
      await page.locator("svelte=PostActionsDropdown").click();
      await page.getByRole("menuitem", { name: /delete/i }).click();
      const confirmDeleteButton = page
        .locator("svelte=alert-dialog-action")
        .filter({ hasText: /Delete/i })
        .first();
      await expect(confirmDeleteButton).toBeVisible();
      await confirmDeleteButton.click();
      await expect(page).toHaveURL(`/circles/${circle}`, { timeout: 10_000 });
    };

    return { deletePost };
  };

  test("download button saves the file in place without navigating", async ({ adminPage }) => {
    const { deletePost } = await createPostWithFile(adminPage);

    try {
      const postUrl = adminPage.url();
      const shareIdsBefore = await getDownloadLinkShareIds();

      const downloadPromise = adminPage.waitForEvent("download");
      await adminPage.getByRole("button", { name: "Download file" }).click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe("test-file.txt");
      expect(adminPage.url()).toBe(postUrl);
      expect(await getDownloadLinkShareIds()).toStrictEqual(shareIdsBefore);
    } finally {
      await deletePost();
    }
  });

  test("copied link downloads the file for a workspace member outside the circle", async ({
    adminPage,
    userPage,
  }) => {
    await adminPage.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const { deletePost } = await createPostWithFile(adminPage);

    try {
      // Chromium requires a focused document for clipboard writes, and userPage
      // steals focus from adminPage when both fixtures are alive.
      await adminPage.bringToFront();
      const shareIdsBefore = await getDownloadLinkShareIds();
      await adminPage.getByRole("button", { name: "Copy file link" }).click();

      // Headless Chromium rejects the actual clipboard write (no durable user
      // activation), so assert the observable core: exactly one link was minted.
      // Recover its share id from Redis instead of the clipboard.
      let mintedShareIds: string[] = [];
      await expect
        .poll(async () => {
          mintedShareIds = (await getDownloadLinkShareIds()).filter(
            (candidate) => !shareIdsBefore.includes(candidate),
          );
          return mintedShareIds.length;
        })
        .toBe(1);
      const [shareId] = mintedShareIds;
      expect(shareId).toMatch(/^[a-z0-9]{24}$/);

      const downloadPromise = userPage.waitForEvent("download");
      await userPage.goto(`/download/${shareId}/test-file.txt`);
      await expect(userPage.getByTestId("downloadCheckingCard")).toBeVisible();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe("test-file.txt");
      await expect(userPage).toHaveURL(`/download/${shareId}/test-file.txt`);
      await expect(userPage.getByTestId("downloadStartedCard")).toBeVisible();
    } finally {
      await deletePost();
    }
  });

  test("unknown share id checks access before showing the expired state", async ({ adminPage }) => {
    await adminPage.goto("/download/not-a-real-share-id/missing-file.pdf");

    await expect(adminPage.getByTestId("downloadCheckingCard")).toBeVisible();
    await expect(adminPage.getByTestId("downloadErrorCard")).toBeVisible({ timeout: 10_000 });
    await expect(
      adminPage.getByRole("heading", { name: "This link is no longer available" }),
    ).toBeVisible();
    await expect(adminPage).toHaveURL("/download/not-a-real-share-id/missing-file.pdf");
    await expect(adminPage.getByTestId("downloadStartedCard")).not.toBeVisible();
  });
});
