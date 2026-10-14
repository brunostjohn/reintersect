import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  isolatedTest,
  makeComment,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";

interface ActivityVisitFixtures {
  circle: TestCircle;
  existingPosts: readonly [TestPost, TestPost];
}

const test = isolatedTest.extend<ActivityVisitFixtures>({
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
  existingPosts: async ({ circle, workspaceActors }, use) => {
    const posts = await Promise.all([
      createPost({ authorMemberId: workspaceActors.admin.memberId, circle }),
      createPost({ authorMemberId: workspaceActors.admin.memberId, circle }),
    ]);
    await use(posts);
  },
});

test.describe("Circle activity visits", () => {
  test("keeps visit badges stable and clears only opened posts", async ({
    adminPage,
    circle,
    existingPosts,
    userPage,
  }) => {
    const [activityPost, otherPost] = existingPosts;
    const activityPreview = adminPage.getByRole("link").filter({ hasText: activityPost.title });
    const otherPreview = adminPage.getByRole("link").filter({ hasText: otherPost.title });

    await circle.navigateTo({ page: adminPage });
    await expect(activityPreview).toBeVisible();
    await awaitServerMutations(adminPage);

    await circle.navigateTo({ page: userPage });

    const fixtureActivityPreview = userPage
      .getByRole("link")
      .filter({ hasText: activityPost.title });
    await expect(
      fixtureActivityPreview.getByText("New conversation", { exact: true }),
    ).toBeVisible();
    await awaitServerMutations(userPage);

    await activityPost.navigateTo({ page: userPage });
    await makeComment({ page: userPage, content: "New activity for another member" });
    await awaitServerMutations(userPage);

    await otherPost.navigateTo({ page: userPage });
    await makeComment({ page: userPage, content: "More activity for another member" });
    await awaitServerMutations(userPage);

    await expect(activityPreview).toBeVisible({ timeout: 30_000 });
    await expect(activityPreview.getByText("New activity", { exact: true })).toBeVisible();
    await expect(otherPreview.getByText("New activity", { exact: true })).toBeVisible();
    await awaitServerMutations(adminPage);

    await otherPreview.click();
    await expect(adminPage).toHaveURL(otherPost.url);

    await adminPage.goBack();

    await expect(adminPage).toHaveURL(circle.url);
    await expect(activityPreview.getByText("New activity", { exact: true })).toBeVisible();
    await expect(otherPreview.getByText("New activity", { exact: true })).toHaveCount(0);

    await activityPreview.click();
    await expect(adminPage).toHaveURL(activityPost.url);

    await adminPage.goBack();

    await expect(adminPage).toHaveURL(circle.url);
    await expect(activityPreview.getByText("New activity", { exact: true })).toHaveCount(0);
    await awaitServerMutations(adminPage);

    await circle.navigateTo({ page: userPage });
    await awaitServerMutations(userPage);
  });
});
