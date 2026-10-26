import { expect, type Page } from "@playwright/test";
import {
  createCircle,
  createPost,
  createPostReplies,
  getPostReadWatermark,
  isolatedTest,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";

const REPLY_COUNT = 24;

interface TestReply {
  content: string;
  id: string;
}

interface UnreadRepliesFixtures {
  circle: TestCircle;
  post: TestPost;
  replies: TestReply[];
}

const test = isolatedTest.extend<UnreadRepliesFixtures>({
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
      content: "Unread replies regression fixture",
      title: "Unread replies regression",
    });

    await use(post);
    await post.deletePost();
  },
  replies: async ({ post, workspaceActors }, use) => {
    const contents = Array.from(
      { length: REPLY_COUNT },
      (_, index) => `Unread reply ${String(index + 1).padStart(2, "0")}`,
    );
    const replies = await createPostReplies({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      contents,
    });
    await use(replies);
  },
});

const unreadCount = async (page: Page) => {
  const text = await page.getByTestId("post-unread-count").textContent();
  const match = text?.match(/(\d+)\s+unread/);
  return match === undefined || match === null ? 0 : Number(match[1]);
};

const replyPosition = (page: Page, replyId: string) =>
  page.evaluate((id) => {
    const main = document.getElementById("main-content");
    const target = document.getElementById(`reply-${id}`);
    if (!(main && target)) return { centerRatio: null };

    const rect = target.getBoundingClientRect();
    const viewport = main.getBoundingClientRect();
    return {
      centerRatio: (rect.top + rect.height / 2 - viewport.top) / main.clientHeight,
    };
  }, replyId);

const LANDING_TIMEOUT_MS = 15_000;

const expectCenteredReply = async (page: Page, replyId: string) => {
  await expect(page.locator(`#reply-${replyId}`)).toBeVisible({ timeout: LANDING_TIMEOUT_MS });
  await expect
    .poll(() => replyPosition(page, replyId).then(({ centerRatio }) => centerRatio ?? -1), {
      timeout: LANDING_TIMEOUT_MS,
    })
    .toBeGreaterThan(0.12);
  await expect
    .poll(() => replyPosition(page, replyId).then(({ centerRatio }) => centerRatio ?? 1), {
      timeout: LANDING_TIMEOUT_MS,
    })
    .toBeLessThan(0.88);
};

const expectNavigationTarget = async (page: Page, previousKey?: string) => {
  const target = page.locator("[data-navigation-target]");
  await expect(target).toHaveCount(1, { timeout: 12_000 });
  await expect(target).toBeVisible();
  const targetKey = () => target.getAttribute("data-vrow-key");
  await expect.poll(targetKey).not.toBeNull();
  if (previousKey !== undefined) await expect.poll(targetKey).not.toBe(previousKey);
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const main = document.getElementById("main-content");
        if (!main) return null;
        const rect = element.getBoundingClientRect();
        const viewport = main.getBoundingClientRect();
        return (rect.top + rect.height / 2 - viewport.top) / main.clientHeight;
      }),
    )
    .toBeGreaterThan(0.35);
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const main = document.getElementById("main-content");
        if (!main) return null;
        const rect = element.getBoundingClientRect();
        const viewport = main.getBoundingClientRect();
        return (rect.top + rect.height / 2 - viewport.top) / main.clientHeight;
      }),
    )
    .toBeLessThan(0.65);

  const key = await target.getAttribute("data-vrow-key");
  if (key === null) throw new Error("Navigation target key missing");
  return key;
};

test.describe("post unread replies", () => {
  test.describe.configure({ timeout: 120_000 });

  test("opens at the top with unread navigation and responsive layout", async ({
    userPage,
    post,
    replies,
    workspaceActors,
  }, testInfo) => {
    await post.navigateTo({ page: userPage });

    const count = userPage.getByTestId("post-unread-count");
    await expect(count).toContainText("unread");
    await expect(count).toHaveClass("sr-only");
    await expect.poll(() => unreadCount(userPage)).toBeGreaterThan(0);
    await expect(userPage.locator(`#reply-${replies[0]?.id}`)).toBeVisible();

    const scrollTop = await userPage
      .locator("#main-content")
      .evaluate((element) => element.scrollTop);
    expect(scrollTop).toBeLessThan(100);

    const postNavigation = userPage.getByRole("navigation", { name: "Post navigation" });
    await expect(postNavigation).toBeVisible();
    await expect(postNavigation.getByRole("button", { name: "Previous thread" })).toBeEnabled();
    await expect(postNavigation.getByRole("button", { name: "Next thread" })).toBeEnabled();
    await userPage.evaluate(() => localStorage.setItem("mode-watcher-mode", "light"));
    await userPage.reload();
    await expect(userPage.locator("html")).not.toHaveClass(/dark/u);
    await expect(postNavigation.getByRole("button", { name: /\d+ unread, jump/ })).toBeVisible();
    await userPage.screenshot({
      path: testInfo.outputPath("unread-light-desktop.png"),
      animations: "disabled",
    });
    await userPage.setViewportSize({ width: 390, height: 844 });
    await expect(postNavigation).toBeVisible();
    await userPage.screenshot({
      path: testInfo.outputPath("unread-light-mobile.png"),
      animations: "disabled",
    });
    await expect
      .poll(
        async () =>
          (
            await getPostReadWatermark({
              memberId: workspaceActors.user.memberId,
              postId: post.id,
            })
          )?.lastSeenReplyId ?? null,
      )
      .not.toBeNull();
    await awaitServerMutations(userPage);
  });

  test("single unread pill and post navigation keep the same post", async ({
    browserName,
    userPage,
    post,
    replies,
  }, testInfo) => {
    const targetReply = replies[Math.floor(replies.length / 2)];
    if (targetReply === undefined) throw new Error("Target reply fixture is missing");

    await userPage.goto(`${post.url}#reply-${targetReply.id}`, { waitUntil: "load" });
    await expect(userPage.getByTestId("postTitle").getByText(post.title)).toBeVisible({
      timeout: 15_000,
    });
    await waitForAppStartup(userPage);
    await expectCenteredReply(userPage, targetReply.id);

    const initialUrl = userPage.url();
    const navigation = userPage.getByTestId("post-unread-navigation");
    const unreadPill = userPage.getByRole("button", {
      name: /\d+ unread, jump to first unread reply/,
    });
    await expect(navigation).toBeVisible();
    await expect(unreadPill).toBeVisible();
    await expect(unreadPill).toHaveCount(1);

    if (browserName === "chromium") {
      await userPage.setViewportSize({ width: 390, height: 844 });
      await expect(unreadPill).toBeVisible();
      await expect(unreadPill).toHaveCount(1);
      await expect(navigation.getByRole("button", { name: "Previous thread" })).toBeHidden();
      await expect(navigation.getByRole("button", { name: "Next thread" })).toBeHidden();
      expect((await unreadPill.innerText()).trim()).toMatch(/^\d+$/u);
      const screenshot = testInfo.outputPath("mobile-unread-navigation.png");
      await userPage.screenshot({ path: screenshot, animations: "disabled" });
      await testInfo.attach("mobile-unread-navigation", {
        path: screenshot,
        contentType: "image/png",
      });
      await userPage.setViewportSize({ width: 1440, height: 900 });
    }

    const countBeforeFirst = await unreadCount(userPage);
    await unreadPill.click();
    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const firstTarget = await expectNavigationTarget(userPage);
    expect(firstTarget).toBe(replies[0]?.id);
    await expect.poll(() => unreadCount(userPage)).toBeLessThan(countBeforeFirst);
    await expect(
      userPage.locator(`[data-vrow-key="${firstTarget}"]`).getByText("New", { exact: true }),
    ).toHaveCount(0);

    const countBeforeNext = await unreadCount(userPage);
    const remainingUnreadPill = userPage.getByRole("button", {
      name: /\d+ unread, jump to first unread reply/,
    });
    await expect(remainingUnreadPill).toBeVisible();
    await remainingUnreadPill.click();
    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const nextTarget = await expectNavigationTarget(userPage, firstTarget);
    expect(nextTarget).not.toBe(firstTarget);
    await expect.poll(() => unreadCount(userPage)).toBeLessThan(countBeforeNext);

    const postNavigation = userPage.getByRole("navigation", { name: "Post navigation" });
    const nextThread = postNavigation.getByRole("button", { name: "Next thread" });
    const previousThread = postNavigation.getByRole("button", { name: "Previous thread" });
    await expect(nextThread).toBeEnabled();
    await nextThread.click();
    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const targetAfterFirstNextThread = await expectNavigationTarget(userPage, nextTarget);
    expect(targetAfterFirstNextThread).not.toBe(nextTarget);

    await expect(nextThread).toBeEnabled();
    await nextThread.click();
    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const targetAfterSecondNextThread = await expectNavigationTarget(
      userPage,
      targetAfterFirstNextThread,
    );
    expect(targetAfterSecondNextThread).not.toBe(targetAfterFirstNextThread);

    await userPage.locator("#main-content").hover();
    await userPage.mouse.wheel(0, -300);
    await expect(postNavigation).not.toHaveAttribute("inert", "");
    await expect(previousThread).toBeEnabled();
    await previousThread.click();
    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const targetAfterPreviousThread = await expectNavigationTarget(
      userPage,
      targetAfterSecondNextThread,
    );
    expect(targetAfterPreviousThread).not.toBe(targetAfterSecondNextThread);

    const composer = userPage.getByTestId("post-floating-composer");
    await expect(composer).toBeVisible();
    await expect(composer.getByRole("textbox")).toBeVisible();
    await expect(userPage).toHaveURL(initialUrl);
    await awaitServerMutations(userPage);
  });

  test("a late permalink keeps skipped replies unread after persisted navigation", async ({
    userPage,
    post,
    replies,
    workspaceActors,
  }) => {
    const lateReply = replies.at(-1);
    if (lateReply === undefined) throw new Error("Late reply fixture is missing");

    await userPage.goto(`${post.url}#reply-${lateReply.id}`, { waitUntil: "load" });
    await expect(userPage.getByTestId("postTitle").getByText(post.title)).toBeVisible({
      timeout: 15_000,
    });
    await expectCenteredReply(userPage, lateReply.id);

    await expect
      .poll(
        async () =>
          (
            await getPostReadWatermark({
              memberId: workspaceActors.user.memberId,
              postId: post.id,
            })
          )?.lastSeenReplyId ?? null,
        { timeout: 15_000 },
      )
      .toBe(lateReply.id);
    await awaitServerMutations(userPage);

    await expect(userPage.getByTestId("post-unread-count")).toContainText("unread");
    await expect.poll(() => unreadCount(userPage)).toBeGreaterThan(2);
    const countAfterLateReply = await unreadCount(userPage);
    const initialUrl = userPage.url();

    const previousButton = userPage.getByRole("button", {
      name: /\d+ unread, jump to first unread reply/,
    });
    await expect(previousButton).toBeVisible();
    await previousButton.click();

    await expect.poll(() => userPage.url()).toBe(initialUrl);
    const newTargetId = await expectNavigationTarget(userPage, lateReply.id);
    expect(newTargetId).not.toBe(lateReply.id);
    await expect.poll(() => unreadCount(userPage)).toBeLessThan(countAfterLateReply);
    await expect(
      userPage.locator(`[data-vrow-key="${newTargetId}"]`).getByText("New", { exact: true }),
    ).toHaveCount(0);
    await awaitServerMutations(userPage);

    const countAfterSamePostJump = await unreadCount(userPage);
    expect(countAfterSamePostJump).toBeLessThan(countAfterLateReply);
    expect(countAfterSamePostJump).toBeGreaterThan(0);

    await userPage.reload({ waitUntil: "load" });
    await expect(userPage.getByTestId("post-unread-count")).toHaveText("All replies read");
  });
});
