import { expect } from "@playwright/test";
import { createCircle, createCircleMembership, makePostThroughUI, test } from "$e2e/fixtures";

test.describe("Creating & deleting posts", () => {
  let circle = "";
  let circleUrl = "";
  let deleteCircle = () => Promise.resolve();

  const postTitle = "Test Post";
  const postContent = "Test Content";

  test.beforeAll(async ({ workspaceActors }) => {
    const circleResource = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    ({ slug: circle, url: circleUrl, deleteCircle } = circleResource);
    await createCircleMembership({
      circle: circleResource,
      memberId: workspaceActors.user.memberId,
    });
  });

  test.afterAll(async () => {
    await deleteCircle();
  });

  test("can create a post", async ({ adminPage }) => {
    await makePostThroughUI({ page: adminPage, circle, postTitle, postContent });
  });

  test("post is visible to another user", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await userPage.goto(circleUrl, { waitUntil: "load" });
    await expect(userPage).toHaveURL(circleUrl);

    await expect(userPage.getByText(title)).toBeVisible();

    await deletePost();
  });

  test("post owner can delete a post from the post view", async ({ adminPage }) => {
    const { title } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const postLinks = adminPage.getByRole("link");
    const postLink = postLinks.filter({ hasText: title }).first();
    await expect(postLink).toBeVisible();

    await postLink.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postTitleOnPage = adminPage.getByTestId("postTitle").getByText(title);
    await expect(postTitleOnPage).toBeVisible();

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();

    await adminPage.getByRole("menuitem", { name: /delete/i }).waitFor();
    await adminPage.getByRole("menuitem", { name: /delete/i }).click();

    await adminPage.getByRole("alertdialog").waitFor();
    const confirmDeleteButton = adminPage
      .locator("svelte=alert-dialog-action")
      .filter({ hasText: /Delete/i })
      .first();
    await expect(confirmDeleteButton).toBeVisible();
    await confirmDeleteButton.click();

    await expect(adminPage).toHaveURL(circleUrl, { timeout: 10_000 });
    await expect(adminPage.getByText(title)).not.toBeVisible();
  });

  test("post owner can delete a post from the circle page", async ({ adminPage }) => {
    const { title } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await expect(adminPage.getByText(title)).toBeVisible();

    await adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .locator("svelte=PostActionsDropdown")
      .click();

    await adminPage.getByRole("menuitem", { name: /delete/i }).waitFor();
    await adminPage.getByRole("menuitem", { name: /delete/i }).click();

    await adminPage.getByRole("alertdialog").waitFor();
    const confirmDeleteButton = adminPage
      .locator("svelte=alert-dialog-action")
      .filter({ hasText: /Delete/i })
      .first();
    await expect(confirmDeleteButton).toBeVisible();
    await confirmDeleteButton.click();

    await expect(adminPage).toHaveURL(circleUrl, { timeout: 10_000 });
    await expect(adminPage.getByText(title)).not.toBeVisible();
  });

  test("non-owner cannot delete another user's post", async ({ adminPage, userPage }) => {
    const { deletePost } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });

    await userPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();

    await expect(userPage.getByRole("menuitem", { name: "Delete conversation" })).not.toBeVisible();

    await expect(userPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();

    await userPage.keyboard.press("Escape");

    await deletePost();
  });

  test("the conversation menu offers a link and an invite to an admin", async ({ adminPage }) => {
    const { deletePost } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();

    await expect(adminPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
    await expect(adminPage.getByRole("menuitem", { name: "Invite people" })).toBeVisible();

    await adminPage.keyboard.press("Escape");

    await deletePost();
  });

  test("breadcrumb navigates back to circle from post view", async ({ adminPage }) => {
    const { title, deletePost } = await makePostThroughUI({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const breadcrumbNav = adminPage.getByRole("navigation", { name: /breadcrumb/i });
    const circleLink = breadcrumbNav.getByRole("link").first();
    await expect(circleLink).toBeVisible();
    await circleLink.click();

    await expect(adminPage).toHaveURL(new RegExp(`/circles/${circle}$`));
    await expect(adminPage.getByText(title)).toBeVisible();

    await deletePost();
  });
});
