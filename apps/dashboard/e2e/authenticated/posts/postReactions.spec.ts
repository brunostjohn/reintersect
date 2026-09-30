import { expect } from "@playwright/test";
import { createCircle, createPost, makePostReaction, type TestCircle, test } from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const postTitle = "Test Post";
const postContent = "Test Content";

test.describe("Creating & deleting reactions", () => {
  let circle = "";
  let deleteCircle = () => Promise.resolve();
  let circleResource: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circleResource = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ({ slug: circle, deleteCircle } = circleResource);
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(async () => {
    await deleteCircle();
  });

  test("post owner can react from the post view", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle });

    await post.deletePost();
  });

  test("phone long press opens reaction details without toggling the reaction", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    try {
      await makePostReaction({ page: adminPage, title: post.title, circle });
      const desktopChip = adminPage.locator("svelte=PostView").getByRole("button", { name: /😂/ });
      await desktopChip.hover();
      await expect(adminPage.getByText(":joy:", { exact: true })).toBeVisible();

      const phoneContext = await browser.newContext({
        ...PHONE_CONTEXT_OPTIONS,
        storageState: workspaceActors.adminStorageState,
      });

      try {
        const phonePage = await phoneContext.newPage();
        await post.navigateTo({ page: phonePage });
        const chip = phonePage.locator("svelte=PostView").getByRole("button", { name: /😂/ });
        await expect(chip).toBeVisible();
        const bounds = await chip.boundingBox();
        if (!bounds) throw new Error("Reaction chip has no bounds");

        const session = await phoneContext.newCDPSession(phonePage);
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        await session.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        await expect(phonePage.getByRole("dialog", { name: ":joy: reactions" })).toBeVisible();
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await session.detach();
        await expect(chip).toHaveAttribute("aria-pressed", "true");
        await expect(chip).toContainText("1");
      } finally {
        await phoneContext.close();
      }
    } finally {
      await post.deletePost();
    }
  });

  test("post owner can delete a reaction from the post view", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();

    await post.deletePost();
  });

  test("post owner can delete a reaction and re-react from the post view", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();
    await makePostReaction({ page: adminPage, title, circle });

    await post.deletePost();
  });

  test("post owner can delete a reaction, re-react, and delete the second reaction from the post view", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("post owner can react from the circle page", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await post.deletePost();
  });

  test("post owner can delete a reaction from the circle page", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    await post.deletePost();
  });

  test("post owner can delete a reaction and re-react from the circle page", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();
    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await post.deletePost();
  });

  test("post owner can delete a reaction, re-react, and delete the second reaction from the circle page", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("non-owner can react from the post view", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: userPage, title, circle });

    await post.deletePost();
  });

  test("non-owner can delete a reaction from the post view", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();

    await post.deletePost();
  });

  test("non-owner can delete a reaction and re-react from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();
    await makePostReaction({ page: userPage, title, circle });

    await post.deletePost();
  });

  test("non-owner can delete a reaction, re-react, and delete the second reaction from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("non-owner can react from the circle page", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    await makePostReaction({ page: userPage, title, circle, fromCircleView: true });

    await post.deletePost();
  });

  test("non-owner can delete a reaction from the circle page", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    await post.deletePost();
  });

  test("non-owner can delete a reaction and re-react from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();
    await makePostReaction({ page: userPage, title, circle, fromCircleView: true });

    await post.deletePost();
  });

  test("non-owner can delete a reaction, re-react, and delete the second reaction from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("two users can react with the same emoji from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });

    const userPostView = userPage.locator("svelte=PostView");
    const reactionBadge = userPostView.getByRole("button", { name: /😂/ });
    await expect(reactionBadge).toBeVisible();

    await reactionBadge.click();

    await expect(reactionBadge).toContainText("2");

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("1");

    await post.deletePost();
  });

  test("same user can react with multiple different emojis from the post view", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction: deleteFirst } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
    });

    const { deleteReaction: deleteSecond } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "👍",
    });

    const postView = adminPage.locator("svelte=PostView");
    await expect(postView.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(postView.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteSecond();
    await deleteFirst();
    await post.deletePost();
  });

  test("two users can react with different emojis from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction: deleteAdminReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
    });

    const { deleteReaction: deleteUserReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      emoji: "👍",
    });

    const userPostView = userPage.locator("svelte=PostView");
    await expect(userPostView.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(userPostView.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteUserReaction();
    await deleteAdminReaction();
    await post.deletePost();
  });

  test("admin reaction is visible to user from the post view", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });

    await expect(
      userPage.locator("svelte=PostView").getByRole("button", { name: /😂/ }),
    ).toBeVisible();

    await deleteReaction();
    await post.deletePost();
  });

  test("reaction count updates correctly when users add and remove reactions from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await post.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle });
    const adminPostView = adminPage.locator("svelte=PostView");
    const adminBadge = adminPostView.getByRole("button", { name: /😂/ });
    await expect(adminBadge).toContainText("1");

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });
    const userPostView = userPage.locator("svelte=PostView");
    const userBadge = userPostView.getByRole("button", { name: /😂/ });
    await expect(userBadge).toBeVisible();
    await userBadge.click();
    await expect(userBadge).toContainText("2");

    await expect(adminPostView.getByRole("button", { name: /😂/ })).toContainText("2");

    await adminPostView.getByRole("button", { name: /😂/ }).click();

    await expect(userPostView.getByRole("button", { name: /😂/ })).toContainText("1");

    await userPostView.getByRole("button", { name: /😂/ }).click();
    await expect(userPostView.getByRole("button", { name: /😂/ })).not.toBeVisible();

    await post.deletePost();
  });
  test("two users can react with the same emoji from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });

    const reactionBadge = userPostPreview.getByRole("button", { name: /😂/ });
    await expect(reactionBadge).toBeVisible();

    await reactionBadge.click();

    await expect(reactionBadge).toContainText("2");

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("1");

    await post.deletePost();
  });

  test("same user can react with multiple different emojis from the circle page", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction: deleteFirst } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
      fromCircleView: true,
    });

    const { deleteReaction: deleteSecond } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "👍",
      fromCircleView: true,
    });

    const postPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(postPreview.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(postPreview.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteSecond();
    await deleteFirst();
    await post.deletePost();
  });

  test("two users can react with different emojis from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction: deleteAdminReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
      fromCircleView: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction: deleteUserReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      emoji: "👍",
      fromCircleView: true,
    });

    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(userPostPreview.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteUserReaction();
    await deleteAdminReaction();
    await post.deletePost();
  });

  test("admin reaction is visible to user from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });

    await expect(userPostPreview.getByRole("button", { name: /😂/ })).toBeVisible();

    await deleteReaction();
    await post.deletePost();
  });

  test("reaction count updates correctly when users add and remove reactions from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });
    await circleResource.navigateTo({ page: adminPage });
    const { title } = post;

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });
    const adminPostPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    const adminBadge = adminPostPreview.getByRole("button", { name: /😂/ });
    await expect(adminBadge).toContainText("1");

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible({ timeout: 30_000 });
    const userBadge = userPostPreview.getByRole("button", { name: /😂/ });
    await expect(userBadge).toBeVisible();
    await userBadge.click();
    await expect(userBadge).toContainText("2");

    await expect(adminBadge).toContainText("2");
    await expect(adminBadge).toHaveAttribute("aria-pressed", "true");
    await adminBadge.click();
    await expect(adminBadge).toHaveAttribute("aria-pressed", "false");
    await expect(adminBadge).toContainText("1");
    await expect(userBadge).toContainText("1");

    await userBadge.click();
    await expect(userBadge).not.toBeVisible();
    await expect(adminBadge).not.toBeVisible();

    await post.deletePost();
  });
});
