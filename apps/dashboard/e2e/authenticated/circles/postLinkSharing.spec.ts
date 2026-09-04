import { expect } from "@playwright/test";
import { createCircle, createPost, test } from "$e2e/fixtures";

test.describe("Post link sharing", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Clipboard API is only supported in Chromium",
  );

  test("copying a post link and navigating to it opens the post page", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    const postTitle = "Link Test";
    const postContent = "Testing copy link functionality";

    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      content: postContent,
      title: postTitle,
    });
    await circle.navigateTo({ page: adminPage });

    // Find the post preview and open the dropdown
    const postPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: post.title })
      .first();
    await expect(postPreview).toBeVisible();

    await postPreview.getByRole("button", { name: "More options", exact: true }).click();

    // Open the Share submenu and click "Copy link"
    await adminPage.getByRole("menuitem", { name: "Share…" }).click();
    await adminPage.getByRole("menuitem", { name: "Copy link" }).click();

    // Read the clipboard
    const clipboardUrl = await adminPage.evaluate(() => navigator.clipboard.readText());

    // Verify the URL matches the expected pattern
    expect(clipboardUrl).toMatch(new RegExp(`/circles/${circle.slug}/conversation/.+`));

    // Navigate to the copied URL
    await adminPage.goto(clipboardUrl, { waitUntil: "load" });

    // Verify the post page loaded with the correct content
    await expect(adminPage).toHaveURL(new RegExp(`/circles/${circle.slug}/conversation/.+`));
    await expect(adminPage.getByTestId("postTitle").getByText(post.title)).toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(postContent)).toBeVisible();

    await circle.deleteCircle();
  });
});
