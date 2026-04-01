import { expect } from "@playwright/test";
import { makeCircle, makePost, test } from "$e2e/fixtures";

test.describe("Post link sharing", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Clipboard API is only supported in Chromium",
  );

  test("copying a post link and navigating to it opens the post page", async ({ adminPage }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    const postTitle = "Link Test";
    const postContent = "Testing copy link functionality";

    const { title, deletePost } = await makePost({
      page: adminPage,
      circle: slug,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    // Find the post preview and open the dropdown
    const postPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(postPreview).toBeVisible();

    await postPreview.locator("svelte=PostActionsDropdown").click();

    // Click "Copy link"
    await adminPage.getByRole("menuitem", { name: /copy link/i }).waitFor();
    await adminPage.getByRole("menuitem", { name: /copy link/i }).click();

    // Read the clipboard
    const clipboardUrl = await adminPage.evaluate(() => navigator.clipboard.readText());

    // Verify the URL matches the expected pattern
    expect(clipboardUrl).toMatch(new RegExp(`/circles/${slug}/conversation/.+`));

    // Navigate to the copied URL
    await adminPage.goto(clipboardUrl, { waitUntil: "load" });

    // Verify the post page loaded with the correct content
    await expect(adminPage).toHaveURL(new RegExp(`/circles/${slug}/conversation/.+`));
    await expect(adminPage.getByTestId("postTitle").getByText(title)).toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(postContent)).toBeVisible();

    await deletePost();
    await deleteCircle();
  });
});
