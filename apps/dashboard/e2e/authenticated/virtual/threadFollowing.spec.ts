import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createCommentThread,
  createPost,
  createThreadReplies,
  isolatedTest,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { installVirtPageCapture, readVirtPageEvents } from "$e2e/fixtures/virtPageEvents";
import { collectFailures } from "$e2e/fixtures/virtualLists";

interface ThreadFollowingFixtures {
  circle: TestCircle;
  post: TestPost;
}

const test = isolatedTest.extend<ThreadFollowingFixtures>({
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });

    await use(circle);
    await circle.deleteCircle();
  },
  post: async ({ circle, workspaceActors }, use) => {
    await use(
      await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
        title: "Thread following",
        content: "Follow the selected thread while keeping other conversations available.",
      }),
    );
  },
});

const composer = (page: Page) => page.getByTestId("post-floating-composer");

const editor = (page: Page) => composer(page).getByRole("textbox");

const targetPill = (page: Page) =>
  composer(page)
    .getByRole("button", { name: /^Replying to .+’s thread$/u })
    .filter({ visible: true });

const replyRow = (page: Page, id: string) => page.locator(`[data-vrow-key="${id}"]`);

const mainScrollTop = (page: Page) =>
  page.locator("#main-content").evaluate((element) => element.scrollTop);

const selectThread = async (row: Locator) => {
  await row.hover();
  await row.getByRole("button", { name: /^(Reply|Reply to Thread)$/u }).click();
};

const SETTLE_TIMEOUT_MS = 30_000;

const expectAtComposer = async (row: Locator, page: Page) => {
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      () =>
        row.evaluateAll((rows, viewportWidth) => {
          const composers = document.querySelectorAll(
            viewportWidth < 448
              ? '[data-testid="post-floating-composer"] .composer-target'
              : '[data-testid="post-floating-composer"]',
          );
          if (rows.length !== 1 || composers.length !== 1) return false;
          const elements = [rows[0], composers[0]];
          if (
            !elements.every((element) => element?.checkVisibility({ visibilityProperty: true }))
          ) {
            return false;
          }
          const rowBox = rows[0]?.getBoundingClientRect();
          const composerBox = composers[0]?.getBoundingClientRect();
          if (!(rowBox && composerBox)) return false;

          const gap = composerBox.y - rowBox.y - rowBox.height;
          return rowBox.y >= 0 && gap >= -2 && gap <= 24;
        }, page.viewportSize()?.width ?? 1440),
      { timeout: SETTLE_TIMEOUT_MS },
    )
    .toBe(true);
};

const sendReply = async (page: Page, content: string) => {
  await editor(page).fill(content);
  await composer(page).getByTestId("sendReplyButton").click();
  await expect(editor(page)).toBeEmpty();
};

const captureReplyMotion = (page: Page, content: string) =>
  page.locator("#main-content").evaluate(
    (element, text) =>
      new Promise<{ firstMove: number; positions: number[] }>((resolve, reject) => {
        const samples: { time: number; offset: number; arrived: boolean }[] = [];
        const started = performance.now();
        const initial = element.scrollTop;
        const sample = () => {
          const now = performance.now();
          samples.push({
            time: now,
            offset: element.scrollTop,
            arrived: element.textContent?.includes(text) ?? false,
          });
          const arrival = samples.find((frame) => frame.arrived);
          if (arrival && now - arrival.time > 750) {
            const moved = samples.find((frame) => Math.abs(frame.offset - initial) > 2);
            resolve({
              firstMove: moved ? moved.time - arrival.time : Number.POSITIVE_INFINITY,
              positions: [...new Set(samples.map((frame) => Math.round(frame.offset)))],
            });
            return;
          }
          if (now - started > 15_000) {
            reject(new Error("Incoming reply did not appear during scroll capture"));
            return;
          }
          requestAnimationFrame(sample);
        };
        sample();
      }),
    content,
  );

const attachScreenshot = async (page: Page, testInfo: TestInfo, name: string) => {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
};

test.describe("selected thread following", () => {
  test.describe.configure({ timeout: 120_000 });

  test("navigates from the resumed thread instead of the previous navigation target", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    const failures = collectFailures(adminPage);
    const first = await createCommentThread({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootContent: "First thread",
    });
    const replies = await createThreadReplies({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootReplyId: first.rootReply.id,
      contents: Array.from({ length: 8 }, (_, index) => `First thread reply ${index + 1}`),
    });
    const tail = replies.at(-1);
    if (!tail) throw new Error("thread fixture is incomplete");
    const second = await createCommentThread({
      post,
      authorMemberId: workspaceActors.user.memberId,
      rootContent: "Second thread",
    });
    await adminPage.goto(`${post.url}#reply-${first.subreply.id}`);
    await selectThread(replyRow(adminPage, first.subreply.id));
    await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
    const navigation = composer(adminPage).getByRole("navigation", { name: "Post navigation" });
    const next = navigation.getByRole("button", { name: "Next thread" });
    const previous = navigation.getByRole("button", { name: "Previous thread" });

    await next.click();
    await expect(replyRow(adminPage, second.rootReply.id)).toHaveAttribute(
      "data-navigation-target",
    );
    await targetPill(adminPage).click();
    await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
    await next.click();
    await expect(replyRow(adminPage, second.rootReply.id)).toHaveAttribute(
      "data-navigation-target",
    );
    await previous.click();
    await expect(replyRow(adminPage, first.rootReply.id)).toHaveAttribute("data-navigation-target");
    expect(failures).toEqual([]);
  });

  test("follows the thread tail, pauses for reading, and resumes from the target pill", async ({
    adminPage,
    userPage,
    post,
    workspaceActors,
  }, testInfo) => {
    const failures = collectFailures(adminPage);
    const thread = await createCommentThread({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootContent: "Selected thread root",
      subreplyContent: "Earlier context in this thread",
    });
    const replies = await createThreadReplies({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootReplyId: thread.rootReply.id,
      contents: Array.from({ length: 12 }, (_, index) => `Thread context ${index + 1}`),
    });
    const laterThread = await createCommentThread({
      post,
      authorMemberId: workspaceActors.user.memberId,
      rootContent: "A later independent thread",
    });
    const middle = replies.at(5);
    const tail = replies.at(-1);
    if (!(middle && tail)) throw new Error("thread fixture is incomplete");

    await adminPage.addInitScript(() => {
      localStorage.setItem("mode-watcher-mode", "system");
    });
    await adminPage.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await adminPage.goto(`${post.url}#reply-${middle.id}`);
    await expect(replyRow(adminPage, middle.id)).toBeVisible({ timeout: 30_000 });
    await selectThread(replyRow(adminPage, middle.id));
    await expect(editor(adminPage)).toBeFocused();
    await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
    await expect(replyRow(adminPage, tail.id).locator("[data-selected-thread]")).toHaveAttribute(
      "data-selected-thread",
      "true",
    );
    await expect(
      replyRow(adminPage, laterThread.rootReply.id).locator("[data-selected-thread]"),
    ).toHaveAttribute("data-selected-thread", "false");

    await userPage.goto(`${post.url}#reply-${thread.rootReply.id}`);
    await selectThread(replyRow(userPage, thread.rootReply.id));
    const [motion] = await Promise.all([
      captureReplyMotion(adminPage, "Incoming while following"),
      sendReply(userPage, "Incoming while following"),
    ]);
    expect(motion.firstMove).toBeLessThan(250);
    expect(motion.positions.length).toBeGreaterThan(3);
    const arrival = adminPage
      .locator("[data-vrow-key]")
      .filter({ hasText: "Incoming while following" });
    await expectAtComposer(arrival, adminPage);
    await expect(editor(adminPage)).toBeFocused();

    await editor(adminPage).fill("My reply while reading earlier context");
    const followingScrollTop = await mainScrollTop(adminPage);
    await adminPage.locator("#main-content").hover({ position: { x: 80, y: 180 } });
    await adminPage.mouse.wheel(0, -500);
    await expect.poll(() => mainScrollTop(adminPage)).toBeLessThan(followingScrollTop - 100);
    const readingScrollTop = await mainScrollTop(adminPage);

    await sendReply(userPage, "Incoming while reading");
    await expect(adminPage.getByText("Incoming while reading", { exact: true })).toBeAttached({
      timeout: 30_000,
    });
    expect(Math.abs((await mainScrollTop(adminPage)) - readingScrollTop)).toBeLessThanOrEqual(2);
    await composer(adminPage).getByTestId("sendReplyButton").click();
    await expect(editor(adminPage)).toBeEmpty();
    await expect(
      userPage.getByText("My reply while reading earlier context", { exact: true }),
    ).toBeVisible({
      timeout: 30_000,
    });
    const ownReply = adminPage
      .locator("[data-vrow-key]")
      .filter({ hasText: "My reply while reading earlier context" });
    await expect(ownReply).toBeInViewport();

    await expect(editor(adminPage)).toBeFocused();
    await targetPill(adminPage).click();
    await expect(editor(adminPage)).toBeFocused();
    await expectAtComposer(ownReply, adminPage);
    await expect(ownReply).not.toHaveAttribute("data-navigation-target");
    await expect(ownReply.locator("[data-selected-thread]")).toHaveAttribute(
      "data-selected-thread",
      "true",
    );

    await sendReply(userPage, "Incoming after resuming");
    const resumedArrival = adminPage
      .locator("[data-vrow-key]")
      .filter({ hasText: "Incoming after resuming" });
    await expectAtComposer(resumedArrival, adminPage);
    await attachScreenshot(adminPage, testInfo, "thread-following-desktop-dark");

    await adminPage.emulateMedia({ colorScheme: "light" });
    await expect(adminPage.locator("html")).not.toHaveClass(/dark/u);
    await attachScreenshot(adminPage, testInfo, "thread-following-desktop-light");

    await adminPage.emulateMedia({ colorScheme: "dark" });
    await adminPage.setViewportSize({ width: 375, height: 760 });
    await expect(adminPage.locator("html")).toHaveClass(/dark/u);
    await expectAtComposer(resumedArrival, adminPage);
    await editor(adminPage).focus();
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();
    await targetPill(adminPage).click();
    await expect(editor(adminPage)).toBeFocused();
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();
    await expectAtComposer(resumedArrival, adminPage);
    await attachScreenshot(adminPage, testInfo, "thread-following-mobile-dark");
    await resumedArrival.getByText("Incoming after resuming", { exact: true }).click();
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();
    await targetPill(adminPage).click();
    await expect(editor(adminPage)).not.toBeFocused();
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();
    await expectAtComposer(resumedArrival, adminPage);
    await awaitServerMutations(adminPage);
    expect(failures).toEqual([]);
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 375, height: 760 },
  ]) {
    test(`preserves distant reading and re-follows on return at ${viewport.width}px`, async ({
      adminPage,
      post,
      workspaceActors,
    }, testInfo) => {
      await adminPage.setViewportSize(viewport);
      const thread = await createCommentThread({
        post,
        authorMemberId: workspaceActors.admin.memberId,
        rootContent: "Long reading thread",
      });
      const replies = await createThreadReplies({
        post,
        authorMemberId: workspaceActors.admin.memberId,
        rootReplyId: thread.rootReply.id,
        contents: Array.from({ length: 35 }, (_, index) => `Reading context ${index + 1}`),
      });
      const tail = replies.at(-1);
      if (!tail) throw new Error("Missing reading tail");
      await adminPage.goto(`${post.url}#reply-${tail.id}`);
      await selectThread(replyRow(adminPage, tail.id));
      await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
      const tailOffset = await mainScrollTop(adminPage);
      await adminPage.locator("#main-content").hover({ position: { x: 80, y: 180 } });
      await adminPage.mouse.wheel(0, -1800);
      await expect.poll(() => mainScrollTop(adminPage)).toBeLessThan(tailOffset - 1200);
      const readingOffset = await mainScrollTop(adminPage);
      await sendReply(adminPage, "Sent from far above the tail");
      const viewReply = composer(adminPage).getByRole("button", {
        name: "View reply",
        exact: true,
      });
      await expect(viewReply).toBeVisible();
      expect(Math.abs((await mainScrollTop(adminPage)) - readingOffset)).toBeLessThanOrEqual(2);
      await attachScreenshot(adminPage, testInfo, `view-reply-${viewport.width}`);
      await viewReply.click();
      const sent = adminPage
        .locator("[data-vrow-key]")
        .filter({ hasText: "Sent from far above the tail" });
      await expectAtComposer(sent, adminPage);
      await expect(viewReply).toHaveCount(0);

      const sentOffset = await mainScrollTop(adminPage);
      await adminPage.locator("#main-content").hover({ position: { x: 80, y: 180 } });
      await adminPage.mouse.wheel(0, -500);
      await expect.poll(() => mainScrollTop(adminPage)).toBeLessThan(sentOffset - 300);
      const away = await mainScrollTop(adminPage);
      await adminPage.mouse.wheel(0, sentOffset - away - 90);
      await expect.poll(() => mainScrollTop(adminPage)).toBeGreaterThan(sentOffset - 95);
      await expect(async () => {
        const positions = await adminPage.locator("#main-content").evaluate(
          (element) =>
            new Promise<number[]>((resolve) => {
              const samples: number[] = [];
              const started = performance.now();
              const sample = () => {
                samples.push(element.scrollTop);
                if (performance.now() - started >= 500) resolve(samples);
                else requestAnimationFrame(sample);
              };
              sample();
            }),
        );
        expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(2);
        expect(positions.at(-1)).toBeLessThan(sentOffset - 80);
      }).toPass({ timeout: 2000 });
      await createThreadReplies({
        post,
        authorMemberId: workspaceActors.user.memberId,
        rootReplyId: thread.rootReply.id,
        contents: ["Incoming after returning by scrolling"],
      });
      await expectAtComposer(
        adminPage
          .locator("[data-vrow-key]")
          .filter({ hasText: "Incoming after returning by scrolling" }),
        adminPage,
      );
      await awaitServerMutations(adminPage);
    });
  }

  test("keeps own and remote replies live at a page boundary before another thread", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    const thread = await createCommentThread({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootContent: "Page boundary thread",
    });
    const replies = await createThreadReplies({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootReplyId: thread.rootReply.id,
      contents: Array.from({ length: 48 }, (_, index) => `Boundary reply ${index + 1}`),
    });
    await createCommentThread({
      post,
      authorMemberId: workspaceActors.user.memberId,
      rootContent: "Thread below the selected thread",
    });
    const tail = replies.at(-1);
    if (!tail) throw new Error("Missing boundary reply");
    await adminPage.goto(post.url);
    await selectThread(replyRow(adminPage, thread.rootReply.id));
    await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
    await createThreadReplies({
      post,
      authorMemberId: workspaceActors.user.memberId,
      rootReplyId: thread.rootReply.id,
      contents: ["Remote reply beyond the original live page"],
    });
    await expectAtComposer(
      adminPage
        .locator("[data-vrow-key]")
        .filter({ hasText: "Remote reply beyond the original live page" }),
      adminPage,
    );
    await sendReply(adminPage, "Own reply beyond the original live page");
    await expectAtComposer(
      adminPage
        .locator("[data-vrow-key]")
        .filter({ hasText: "Own reply beyond the original live page" }),
      adminPage,
    );
    await awaitServerMutations(adminPage);
  });

  test("jumps to an unloaded tail without loading every reply in a very long thread", async ({
    adminPage,
    post,
    workspaceActors,
  }) => {
    const failures = collectFailures(adminPage);
    const thread = await createCommentThread({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootContent: "Very long selected thread",
    });
    const replies = await createThreadReplies({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootReplyId: thread.rootReply.id,
      contents: Array.from({ length: 400 }, (_, index) => `Long thread reply ${index + 1}`),
    });
    await createCommentThread({
      post,
      authorMemberId: workspaceActors.user.memberId,
      rootContent: "The post continues after the long thread",
    });
    const tail = replies.at(-1);
    const middle = replies.at(200);
    if (!(tail && middle)) throw new Error("long thread fixture is incomplete");

    await installVirtPageCapture(adminPage);
    await adminPage.goto(`${post.url}#reply-${thread.subreply.id}`);
    await expect(replyRow(adminPage, thread.subreply.id)).toBeVisible({ timeout: 30_000 });
    await expect(replyRow(adminPage, tail.id)).toHaveCount(0);
    await selectThread(replyRow(adminPage, thread.subreply.id));

    await expectAtComposer(replyRow(adminPage, tail.id), adminPage);
    await expect(targetPill(adminPage)).toBeEnabled();
    await expect(editor(adminPage)).toBeFocused();
    const pages = await readVirtPageEvents(adminPage);
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.reduce((requested, page) => requested + page.limit, 0)).toBeLessThan(
      replies.length,
    );
    await expect(replyRow(adminPage, middle.id)).toHaveCount(0);
    expect(failures).toEqual([]);
  });
});
