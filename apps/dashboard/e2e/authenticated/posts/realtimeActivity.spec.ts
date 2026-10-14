import { expect } from "@playwright/test";
import {
  createCircle,
  createPost,
  isolatedTest,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";

interface RealtimeActivityFixtures {
  circle: TestCircle;
  post: TestPost;
}

const test = isolatedTest.extend<RealtimeActivityFixtures>({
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
  post: async ({ circle, workspaceActors }, use) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
    });
    await use(post);
    await post.deletePost();
  },
});

test.describe("Realtime post activity", () => {
  test("shows another viewer until they leave the post", async ({ adminPage, post, userPage }) => {
    await Promise.all([post.navigateTo({ page: adminPage }), post.navigateTo({ page: userPage })]);

    const presenceIndicator = adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByText("1 here", { exact: true });
    await expect(presenceIndicator).toBeVisible();

    await userPage.goto("/", { waitUntil: "load" });

    await expect(presenceIndicator).toBeHidden();
  });

  test("shows another member typing until they leave the post", async ({
    adminPage,
    post,
    userPage,
    workspaceActors,
  }) => {
    await Promise.all([post.navigateTo({ page: adminPage }), post.navigateTo({ page: userPage })]);

    const userComposer = userPage.getByTestId("post-floating-composer");
    await userComposer.getByRole("textbox").pressSequentially("Typing from another browser");

    const typingIndicator = adminPage
      .locator(".typing-panel")
      .filter({ hasText: `${workspaceActors.user.name} is typing…` });
    await expect(typingIndicator).toBeVisible();

    await userPage.goto("/", { waitUntil: "load" });

    await expect(typingIndicator).toBeHidden();
  });
});
