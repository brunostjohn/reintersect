import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createCircleMembership,
  createCommentThread,
  createPost,
  createTestPostDecision,
  createTestTopCommenters,
  isolatedTest,
  makeComment,
  setTestMemberCreatedAt,
  shortId,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const SEASONED_MEMBER_DAYS = 20;

const test = isolatedTest.extend<{ circle: TestCircle; post: TestPost }>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
      name: `Nudges ${shortId()}`,
    });

    await use(circle);
    await circle.deleteCircle();
  },
  post: async ({ circle, workspaceActors }, use) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Decide on the rollout ${shortId()}`,
      content: "We need to pick one of the two rollout plans before Friday.",
    });

    await use(post);
  },
});

const decideNudge = (page: Page) =>
  page.locator('[role="status"]').filter({ hasText: "Ready to decide?" });

const executeNudge = (page: Page) =>
  page.locator('[role="status"]').filter({ hasText: "Decided." });

const replyAs = async (page: Page, post: TestPost, content: string) => {
  await post.navigateTo({ page });
  await makeComment({ page, content });
  await awaitServerMutations(page);
};

test.describe("conversation nudges", () => {
  test("a busy conversation asks for a decision and Resolve starts a run without a dialog", async ({
    adminPage,
    post,
    userPage,
  }) => {
    await replyAs(adminPage, post, `Plan A keeps the current schedule ${shortId()}`);
    await replyAs(userPage, post, `Plan B ships a week later but safer ${shortId()}`);

    await adminPage.reload({ waitUntil: "load" });

    const nudge = decideNudge(adminPage);
    await expect(nudge).toBeVisible({ timeout: 30_000 });
    await expect(nudge).toContainText("have replied.");

    await nudge.getByRole("button", { name: "Resolve" }).click();

    await expect(adminPage.getByRole("dialog")).toHaveCount(0);
    await expect(adminPage.getByTestId("decisionPending")).toBeVisible({ timeout: 15_000 });
    await expect(
      adminPage.getByTestId("decisionPending").getByRole("button", { name: "Cancel" }),
    ).toBeVisible();
    await expect(nudge).toBeHidden();

    await adminPage.getByTestId("decisionPending").getByRole("button", { name: "Cancel" }).click();
    await expect(adminPage.getByTestId("decisionPending")).toBeHidden({ timeout: 30_000 });
    await awaitServerMutations(adminPage);
  });

  test("hiding the decide nudge keeps it hidden after a reload and in a new session", async ({
    adminPage,
    browser,
    post,
    workspaceActors,
  }) => {
    await createCommentThread({ authorMemberId: workspaceActors.admin.memberId, post });
    await createTestTopCommenters({
      memberIds: [workspaceActors.admin.memberId, workspaceActors.user.memberId],
      post,
    });

    await post.navigateTo({ page: adminPage });

    const nudge = decideNudge(adminPage);
    await expect(nudge).toBeVisible({ timeout: 30_000 });

    await nudge.getByRole("button", { name: "Hide this suggestion" }).click();
    await expect(nudge).toBeHidden();
    await awaitServerMutations(adminPage);

    await adminPage.reload({ waitUntil: "load" });
    await expect(adminPage.getByTestId("postTitle")).toBeVisible({ timeout: 30_000 });
    await expect(decideNudge(adminPage)).toBeHidden();

    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    const freshPage = await context.newPage();

    try {
      await post.navigateTo({ page: freshPage });
      await expect(freshPage.getByTestId("postContent")).toBeVisible({ timeout: 30_000 });
      await expect(decideNudge(freshPage)).toBeHidden();
    } finally {
      await context.close();
    }
  });

  test("a member who has resolved a decision before is left alone", async ({
    adminPage,
    circle,
    post,
    userPage,
    workspaceActors,
  }) => {
    const decided = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Already decided ${shortId()}`,
    });

    await createCommentThread({ authorMemberId: workspaceActors.admin.memberId, post });
    await createTestTopCommenters({
      memberIds: [workspaceActors.admin.memberId, workspaceActors.user.memberId],
      post,
    });
    await createTestPostDecision({
      post: decided,
      resolvedByMemberId: workspaceActors.user.memberId,
    });

    await post.navigateTo({ page: adminPage });
    await expect(decideNudge(adminPage)).toBeVisible({ timeout: 30_000 });

    await post.navigateTo({ page: userPage });
    await expect(userPage.getByTestId("postContent")).toBeVisible({ timeout: 30_000 });
    await expect(decideNudge(userPage)).toBeHidden();

    await decided.deletePost();
  });

  test("a decided conversation asks for the work to be handed over", async ({
    circle,
    post,
    testUser,
    testUserPage: page,
    workspaceActors,
  }) => {
    await createCircleMembership({ circle, memberId: testUser.memberId });
    await createTestPostDecision({
      post,
      resolvedByMemberId: workspaceActors.user.memberId,
    });

    await post.navigateTo({ page });

    await expect(page.getByTestId("decisionBlock")).toBeVisible({ timeout: 30_000 });

    const nudge = executeNudge(page);
    await expect(nudge).toBeVisible({ timeout: 30_000 });
    await expect(nudge).toContainText("Decided.");
    await expect(nudge.getByRole("button", { name: "Connect plan" })).toBeVisible();

    await nudge.getByRole("button", { name: "Hide this suggestion" }).click();
    await expect(nudge).toBeHidden();
    await awaitServerMutations(page);

    await page.reload({ waitUntil: "load" });
    await expect(page.getByTestId("decisionBlock")).toBeVisible({ timeout: 30_000 });
    await expect(executeNudge(page)).toBeHidden();
  });

  test("an established member in a workspace that already decides stays quiet", async ({
    adminPage,
    circle,
    post,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const decided = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Settled workspace ${shortId()}`,
    });
    await createCircleMembership({ circle, memberId: testUser.memberId });

    await createCommentThread({ authorMemberId: workspaceActors.admin.memberId, post });
    await createTestTopCommenters({
      memberIds: [workspaceActors.admin.memberId, testUser.memberId],
      post,
    });
    await createTestPostDecision({
      post: decided,
      resolvedByMemberId: workspaceActors.user.memberId,
    });
    await setTestMemberCreatedAt({ daysAgo: SEASONED_MEMBER_DAYS, memberId: testUser.memberId });

    await post.navigateTo({ page: adminPage });
    await expect(decideNudge(adminPage)).toBeVisible({ timeout: 30_000 });

    await post.navigateTo({ page: testUserPage });
    await expect(testUserPage.getByTestId("postContent")).toBeVisible({ timeout: 30_000 });
    await expect(decideNudge(testUserPage)).toBeHidden();

    for (const page of [adminPage, testUserPage]) {
      await page.getByRole("link", { name: "Home", exact: true }).click();
      await expect(page.getByTestId("postContent")).toBeHidden();
      await awaitServerMutations(page);
    }

    await decided.deletePost();
  });
});
