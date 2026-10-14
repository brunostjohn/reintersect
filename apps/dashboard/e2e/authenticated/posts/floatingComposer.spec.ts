import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createCommentThread,
  createPost,
  createPostReplies,
  isolatedTest,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { fillEditor } from "$e2e/fixtures/tiptap";
import { collectFailures } from "$e2e/fixtures/virtualLists";

type TestThread = Awaited<ReturnType<typeof createCommentThread>>;

interface FloatingComposerFixtures {
  circle: TestCircle;
  post: TestPost;
  thread: TestThread;
}

const test = isolatedTest.extend<FloatingComposerFixtures>({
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
        title: "Floating composer behavior",
        content: "The reply composer should keep its draft while changing targets.",
      }),
    );
  },
  thread: async ({ post, workspaceActors }, use) => {
    await use(
      await createCommentThread({
        authorMemberId: workspaceActors.admin.memberId,
        post,
        rootContent: "The thread target should remain available after navigation.",
      }),
    );
  },
});

const floatingComposer = (page: Page) => page.getByTestId("post-floating-composer");

const floatingEditor = (page: Page) => floatingComposer(page).getByRole("textbox");

const threadTarget = (page: Page) =>
  floatingComposer(page)
    .getByRole("button", { name: /^Replying to .+’s thread$/u })
    .filter({ visible: true });

const postTarget = (page: Page) =>
  floatingComposer(page)
    .getByRole("button", { name: "Reply to post instead", exact: true })
    .filter({ visible: true });

const typingPanel = (page: Page) => floatingComposer(page).locator(".typing-panel");

const typingAccessibleLabel = (page: Page) => typingPanel(page).locator('[aria-live="polite"]');

const typingVisibleText = (page: Page) => typingPanel(page).locator(".typing-item.shimmer:visible");

const expectTypingFits = async (page: Page) => {
  await expect
    .poll(() =>
      typingPanel(page).evaluate((panel) => {
        const bounds = panel.getBoundingClientRect();
        const items = [...panel.querySelectorAll<HTMLElement>(".typing-item")];
        return (
          panel
            .getAnimations({ subtree: true })
            .every(
              (animation) =>
                animation.playState !== "running" ||
                animation.effect?.getTiming().iterations === Infinity,
            ) &&
          items.every((item) => {
            const rect = item.getBoundingClientRect();
            return (
              rect.left >= bounds.left &&
              rect.right <= bounds.right &&
              rect.top >= bounds.top &&
              rect.bottom <= bounds.bottom &&
              item.scrollWidth <= item.clientWidth
            );
          })
        );
      }),
    )
    .toBe(true);
};

const expectVerticalOverlap = async (first: Locator, second: Locator) => {
  await expect
    .poll(async () => {
      const [firstBox, secondBox] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      if (!(firstBox && secondBox)) return false;
      return (
        Math.min(firstBox.y + firstBox.height, secondBox.y + secondBox.height) >
        Math.max(firstBox.y, secondBox.y)
      );
    })
    .toBe(true);
};

const expectVerticalSeparation = async (first: Locator, second: Locator) => {
  await expect
    .poll(async () => {
      const [firstBox, secondBox] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      if (!(firstBox && secondBox)) return false;
      return (
        firstBox.y + firstBox.height <= secondBox.y || secondBox.y + secondBox.height <= firstBox.y
      );
    })
    .toBe(true);
};

const openThreadTarget = async (page: Page, rootReplyId: string) => {
  const reply = page.locator(`#reply-${rootReplyId}`);
  await expect(reply).toBeVisible({ timeout: 30_000 });
  await reply.hover();

  const replyButton = reply.getByRole("button", { name: "Reply", exact: true });
  await expect(replyButton).toBeVisible();
  await replyButton.click();
  await expect(threadTarget(page)).toHaveCount(1);
  await expect(threadTarget(page)).toBeEnabled();
};

const subreplyWithText = (page: Page, content: string) =>
  page.locator('[id*="-subreply-"]').filter({ hasText: content }).first();

const attachScreenshot = async (page: Page, testInfo: TestInfo, name: string) => {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
};

const leaveAndReturnToPost = async (page: Page) => {
  const url = page.url();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(floatingComposer(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(floatingComposer(page)).toBeVisible();
};

test.describe("floating reply composer", () => {
  test.describe.configure({ timeout: 120_000 });

  test("expands an overflowing desktop draft and collapses without losing it", async ({
    adminPage,
    post,
  }, testInfo) => {
    await adminPage.setViewportSize({ width: 1280, height: 900 });
    await adminPage.emulateMedia({ reducedMotion: "no-preference" });
    await post.navigateTo({ page: adminPage });
    const composer = floatingComposer(adminPage);
    const editor = floatingEditor(adminPage);
    const expand = composer.getByRole("button", { name: "Expand composer", exact: true });
    const collapse = composer.getByRole("button", { name: "Collapse composer", exact: true });
    await expect(expand).toBeHidden();
    const content = Array.from(
      { length: 40 },
      (_, index) => `Detailed draft line ${index + 1}`,
    ).join("\n");
    await editor.fill(content);
    await expect(expand).toBeVisible();
    const compact = await composer.boundingBox();
    await expand.click();
    await expect(collapse).toBeVisible();
    await expect(composer.locator(".composer-scroll-area")).toHaveCSS(
      "transition-duration",
      "0.2s",
    );
    await expect(editor).toBeFocused();
    await expect
      .poll(async () => (await composer.boundingBox())?.height ?? 0)
      .toBeGreaterThan((compact?.height ?? 0) + 150);
    await expect(editor).toHaveText(content, { useInnerText: true });
    await attachScreenshot(adminPage, testInfo, "expanded-desktop-composer");

    await composer.getByRole("button", { name: "Insert emoji", exact: true }).click();
    const picker = adminPage.locator("[data-popover-content]");
    await expect(picker).toBeVisible();
    await picker.getByRole("textbox").fill("smile");
    await expect(collapse).toBeVisible();
    await picker.getByRole("textbox").press("Escape");
    await expect(picker).toBeHidden();
    await expect(collapse).toBeVisible();

    await editor.click();
    await editor.press("ControlOrMeta+A");
    await editor.press("Escape");
    await expect(collapse).toBeVisible();
    await editor.press("Escape");
    await expect(expand).toBeVisible();
    await expect(editor).toBeFocused();
    await expect
      .poll(async () =>
        Math.abs(((await composer.boundingBox())?.height ?? 0) - (compact?.height ?? 0)),
      )
      .toBeLessThan(1);
    await expect(editor.locator("p").last()).toBeInViewport({ ratio: 0.99 });
    await expand.click();
    await adminPage.getByTestId("postTitle").getByText(post.title, { exact: true }).click();
    await expect(expand).toBeVisible();
    await expect(editor).toHaveText(content, { useInnerText: true });

    await expand.click();
    await collapse.click();
    await expect(editor).toBeFocused();
    await editor.fill("A shorter draft");
    await expect(expand).toBeHidden();
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await expect(composer.locator(".composer-scroll-area")).toHaveCSS(
      "transition-property",
      "none",
    );
    await editor.fill(content);
    await expand.click();
    await adminPage.setViewportSize({ width: 767, height: 844 });
    await expect(collapse).toBeHidden();
    await expect(expand).toBeHidden();
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await expect(collapse).toBeHidden();
    await expect(expand).toBeHidden();
    await expect(editor).toHaveText(content, { useInnerText: true });
  });

  test("next beyond the last thread reaches the end without a reactive crash", async ({
    adminPage,
    post,
    thread,
  }) => {
    const failures = collectFailures(adminPage);
    await adminPage.setViewportSize({ width: 1280, height: 600 });
    await post.navigateTo({ page: adminPage });
    await openThreadTarget(adminPage, thread.rootReply.id);
    await threadTarget(adminPage).click();

    const next = floatingComposer(adminPage).getByRole("button", { name: "Next thread" });
    await next.click();
    await expect(next).toBeEnabled();
    await expect
      .poll(() =>
        adminPage
          .locator("#main-content")
          .evaluate((element) =>
            Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop),
          ),
      )
      .toBeLessThanOrEqual(1);
    await next.click();
    await expect(next).toBeEnabled();
    await floatingEditor(adminPage).fill("The composer still works after the final thread.");
    await expect(floatingEditor(adminPage)).toContainText("The composer still works");
    expect(failures).toEqual([]);
  });

  test("keeps navigation and editor controls usable while empty or focused", async ({
    adminPage,
    post,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });

    const composer = floatingComposer(adminPage);
    const editor = composer.getByRole("textbox", { name: "Reply", exact: true });

    await expect(composer).toBeVisible({ timeout: 30_000 });
    await expect(postTarget(adminPage)).toBeHidden();
    await expect(composer.getByRole("button", { name: "Reply to post instead" })).toHaveCount(0);
    await expect(composer.getByRole("button", { name: "Attach file", exact: true })).toBeVisible();
    await expect(composer.getByRole("button", { name: "Insert emoji", exact: true })).toBeVisible();
    await expect(composer.getByTestId("sendReplyButton")).toBeVisible();
    await expect(composer.getByRole("status").filter({ hasText: "Replying to post" })).toHaveText(
      "Replying to post",
    );
    await expect(composer.getByRole("navigation", { name: "Post navigation" })).toBeVisible();
    await expect(composer.getByRole("button", { name: "Reply to post", exact: true })).toHaveCount(
      0,
    );

    await editor.fill("Keep the composer steady");
    await expect(editor).toContainText("Keep the composer steady");

    await editor.fill("");
    await editor.click();
    await composer.getByRole("button", { name: "Insert emoji", exact: true }).click();
    const emojiSearch = adminPage.getByPlaceholder("Search for an emoji...");
    await emojiSearch.focus();
    await emojiSearch.press("Escape");
    await expect(composer.getByRole("button", { name: "Insert emoji", exact: true })).toBeFocused();
    await composer.getByRole("button", { name: "Insert emoji", exact: true }).click();
    await emojiSearch.fill("party popper");
    await adminPage.getByRole("button", { name: "🎉", exact: true }).click();
    await expect(editor).toBeFocused();
    await expect(editor).toContainText("🎉");
    await editor.press("ControlOrMeta+A");
    await editor.press("Backspace");

    await adminPage.getByTestId("postTitle").click();
    await expect(editor).not.toBeFocused();
    await attachScreenshot(adminPage, testInfo, "composer-desktop-controls");
  });

  test("preserves a draft while switching from the post to a thread and back", async ({
    adminPage,
    browserName,
    post,
    thread,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });

    const draft = "Keep this draft while I choose a thread.";
    const editor = floatingEditor(adminPage);
    const otherThreadContent = "Another thread by the same author.";
    await fillEditor({ locator: floatingComposer(adminPage), text: otherThreadContent });
    await floatingComposer(adminPage).getByTestId("sendReplyButton").click();
    await awaitServerMutations(adminPage);
    const otherThread = adminPage.locator('[id^="reply-"]').filter({ hasText: otherThreadContent });
    await expect(otherThread).toBeVisible();
    await editor.fill(draft);
    await expect(editor).toContainText(draft);

    await openThreadTarget(adminPage, thread.rootReply.id);
    await expect(editor).toContainText(draft);
    await expect(threadTarget(adminPage)).toBeVisible();
    await expect(
      floatingComposer(adminPage).getByRole("status").filter({ hasText: "Replying to" }),
    ).toHaveText((await threadTarget(adminPage).getAttribute("aria-label")) ?? "");
    await threadTarget(adminPage).hover();
    await expect(threadTarget(adminPage)).not.toHaveAttribute("title");
    await attachScreenshot(adminPage, testInfo, "composer-target-hover-desktop");
    await postTarget(adminPage).hover();
    await attachScreenshot(adminPage, testInfo, "composer-target-clear-hover-desktop");
    await threadTarget(adminPage).focus();
    const nextControlKey =
      browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await threadTarget(adminPage).press(nextControlKey);
    await expect(postTarget(adminPage)).toBeFocused();
    await attachScreenshot(adminPage, testInfo, "composer-target-keyboard-focus");

    await otherThread.hover();
    const otherSourceAction = otherThread.getByRole("button", { name: "Reply", exact: true });
    await otherSourceAction.click();
    await expect(editor).toContainText(draft);

    await postTarget(adminPage).click();
    await expect(postTarget(adminPage)).toBeHidden();
    await expect(threadTarget(adminPage)).toHaveCount(0);
    await expect(editor).toContainText(draft);
    await expect(
      floatingComposer(adminPage).getByRole("status").filter({ hasText: "Replying to post" }),
    ).toHaveText("Replying to post");
  });

  test("sends a thread reply and keeps the selected thread target", async ({
    adminPage,
    post,
    thread,
    userPage,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });
    await openThreadTarget(adminPage, thread.rootReply.id);
    await attachScreenshot(adminPage, testInfo, "selected-thread-neutral-outline");

    const content = "A durable reply from the floating thread composer.";
    const composer = floatingComposer(adminPage);
    await floatingEditor(adminPage).fill(`${content}${"\n".repeat(30)}`);
    const scrollTop = await adminPage
      .locator("#main-content")
      .evaluate((element) => element.scrollTop);
    await composer.getByTestId("sendReplyButton").click();
    await expect(floatingEditor(adminPage)).toHaveText("", { timeout: 1500 });
    await expect(subreplyWithText(adminPage, content)).toBeVisible();
    await expect(adminPage.locator("[data-navigation-target]")).toHaveCount(0);
    await expect
      .poll(() =>
        adminPage
          .locator("#main-content")
          .evaluate(
            (element, previousScrollTop) =>
              Math.abs(
                element.scrollTop -
                  Math.min(previousScrollTop, element.scrollHeight - element.clientHeight),
              ),
            scrollTop,
          ),
      )
      .toBeLessThanOrEqual(1);

    await expect(threadTarget(adminPage)).toBeVisible();
    await expect(floatingEditor(adminPage)).toHaveText("");
    await awaitServerMutations(adminPage);

    await expect(threadTarget(adminPage)).toBeVisible();
    await post.navigateTo({ page: userPage });
    await expect(subreplyWithText(userPage, content)).toBeVisible({ timeout: 30_000 });
  });

  test("up arrow edits a virtualized own reply from before this visit", async ({
    adminPage,
    post,
    thread,
    workspaceActors,
  }) => {
    await createPostReplies({
      authorMemberId: workspaceActors.user.memberId,
      post,
      contents: Array.from({ length: 70 }, (_, index) => `Later reply ${index}`),
    });
    await post.navigateTo({ page: adminPage });
    const composerEditor = floatingEditor(adminPage);
    const reply = adminPage.locator(`#reply-${thread.rootReply.id}-subreply-${thread.subreply.id}`);
    await expect(reply).toBeVisible();
    await adminPage.locator("#main-content").evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(reply).toHaveCount(0);

    await composerEditor.press("ArrowUp");
    await expect(reply.getByRole("textbox")).toBeFocused();
    await expect(reply).toBeInViewport();
    await expect(composerEditor).toBeEmpty();
  });

  test("restores the draft destination after navigation and persists target-only changes", async ({
    adminPage,
    post,
    thread,
    userPage,
    workspaceActors,
  }) => {
    const otherThread = await createCommentThread({
      authorMemberId: workspaceActors.user.memberId,
      post,
      rootContent: "The restored draft belongs in this other thread.",
    });
    await post.navigateTo({ page: adminPage });
    await openThreadTarget(adminPage, thread.rootReply.id);
    const originalTarget = await threadTarget(adminPage).getAttribute("aria-label");
    const content = "Keep both this draft and its destination when I come back.";
    const editor = floatingEditor(adminPage);
    await editor.fill(content);

    await leaveAndReturnToPost(adminPage);
    await expect(editor).toHaveText(content);
    await expect(editor).not.toBeFocused();
    await expect(threadTarget(adminPage)).toHaveAccessibleName(originalTarget ?? "");

    await postTarget(adminPage).click();
    await leaveAndReturnToPost(adminPage);
    await expect(editor).toHaveText(content);
    await expect(editor).not.toBeFocused();
    await expect(threadTarget(adminPage)).toHaveCount(0);

    await openThreadTarget(adminPage, otherThread.rootReply.id);
    const changedTarget = await threadTarget(adminPage).getAttribute("aria-label");
    expect(changedTarget).not.toBe(originalTarget);
    await leaveAndReturnToPost(adminPage);
    await expect(editor).toHaveText(content);
    await expect(editor).not.toBeFocused();
    await expect(threadTarget(adminPage)).toHaveAccessibleName(changedTarget ?? "");

    await floatingComposer(adminPage).getByTestId("sendReplyButton").click();
    await expect(editor).toBeEmpty();
    await post.navigateTo({ page: userPage });
    await expect(
      userPage
        .locator(`[id^="reply-${otherThread.rootReply.id}-subreply-"]`)
        .filter({ hasText: content }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("keeps a restored draft when its thread was deleted while away", async ({
    adminPage,
    post,
    thread,
    userPage,
  }) => {
    await Promise.all([post.navigateTo({ page: adminPage }), post.navigateTo({ page: userPage })]);
    await openThreadTarget(userPage, thread.rootReply.id);
    const content = "This draft must survive the thread being deleted.";
    await floatingEditor(userPage).fill(content);
    await userPage.getByRole("link", { name: "Home", exact: true }).click();
    await expect(userPage).toHaveURL("/");
    await expect(floatingComposer(userPage)).toHaveCount(0);

    const rootReply = adminPage.locator(`#reply-${thread.rootReply.id}`);
    await rootReply.hover();
    await rootReply.getByTestId("replyMoreOptions").click();
    await adminPage.getByRole("menuitem", { name: "Delete reply", exact: true }).click();
    await adminPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete my reply", exact: true })
      .click();
    await expect(rootReply).toHaveCount(0);
    await awaitServerMutations(adminPage);

    await userPage.goBack();
    await expect(floatingEditor(userPage)).toHaveText(content);
    await expect(floatingEditor(userPage)).not.toBeFocused();
    await expect(
      userPage.getByText(
        "This thread is no longer available. Your draft is now replying to the post.",
      ),
    ).toBeVisible();
    await expect(threadTarget(userPage)).toHaveCount(0);
    await expect(floatingComposer(userPage).getByTestId("sendReplyButton")).toBeEnabled();
    await expect(userPage.locator(`#reply-${thread.rootReply.id}`)).toHaveCount(0);

    await leaveAndReturnToPost(userPage);
    await expect(floatingEditor(userPage)).toHaveText(content);
    await expect(threadTarget(userPage)).toHaveCount(0);
  });

  test("Escape only clears an empty thread target", async ({ adminPage, post, thread }) => {
    await post.navigateTo({ page: adminPage });
    await openThreadTarget(adminPage, thread.rootReply.id);

    const editor = floatingEditor(adminPage);
    await editor.fill("Keep the target while this has content.");
    await editor.press("Escape");
    await expect(threadTarget(adminPage)).toBeVisible();

    await editor.press("ControlOrMeta+A");
    await editor.press("Backspace");
    await expect(editor).toBeEmpty();
    await editor.press("Escape");
    await expect(threadTarget(adminPage)).toHaveCount(0);
    await expect(postTarget(adminPage)).toBeHidden();
    await awaitServerMutations(adminPage);
  });

  test("scopes typing indicators to the selected post or thread", async ({
    adminPage,
    post,
    thread,
    userPage,
    workspaceActors,
  }, testInfo) => {
    await Promise.all([post.navigateTo({ page: adminPage }), post.navigateTo({ page: userPage })]);

    await fillEditor({ locator: floatingComposer(userPage), text: "Typing at the post" });

    const typingLabel = `${workspaceActors.user.name} is typing…`;
    const adminComposer = floatingComposer(adminPage);
    await expect(typingAccessibleLabel(adminPage)).toHaveText(typingLabel);
    await expect(typingVisibleText(adminPage)).toBeVisible();
    await attachScreenshot(adminPage, testInfo, "composer-post-typing-desktop");

    await adminPage.setViewportSize({ width: 390, height: 844 });
    const mobileNavigation = adminComposer.getByRole("navigation", { name: "Post navigation" });
    await expect(mobileNavigation).toBeVisible();
    await expect(mobileNavigation.getByRole("button", { name: "Previous thread" })).toBeHidden();
    await expect(mobileNavigation.getByRole("button", { name: "Next thread" })).toBeVisible();
    await expectVerticalOverlap(mobileNavigation, typingVisibleText(adminPage));
    await expectTypingFits(adminPage);
    await attachScreenshot(adminPage, testInfo, "composer-post-typing-mobile");

    await openThreadTarget(adminPage, thread.rootReply.id);
    await expect(typingVisibleText(adminPage)).toHaveCount(0);

    await openThreadTarget(userPage, thread.rootReply.id);
    await floatingEditor(userPage).pressSequentially("Typing in the thread");
    await expect(typingAccessibleLabel(adminPage)).toHaveText(typingLabel);
    await expect(typingVisibleText(adminPage)).toBeVisible();
    await expect(
      adminPage.locator("[data-permalink-ring]").locator('[aria-live="polite"]'),
    ).toHaveCount(0);
    await expect(threadTarget(adminPage)).toBeVisible();
    const targetText = threadTarget(adminPage).locator("span.truncate");
    await expect(targetText).toContainText("Bruno’s thread");
    await expect(threadTarget(adminPage)).toHaveAccessibleName(/Replying to .+’s thread/u);
    await expectVerticalOverlap(targetText, typingVisibleText(adminPage));
    await expectVerticalSeparation(mobileNavigation, targetText);
    await expect
      .poll(() => targetText.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true);
    await expectTypingFits(adminPage);
    await attachScreenshot(adminPage, testInfo, "composer-thread-typing-mobile");
    await adminPage.setViewportSize({ width: 320, height: 844 });
    await expect(threadTarget(adminPage)).toBeVisible();
    await expect(mobileNavigation).toBeVisible();
    await expect(mobileNavigation.getByRole("button", { name: "Previous thread" })).toBeHidden();
    await expect(mobileNavigation.getByRole("button", { name: "Next thread" })).toBeVisible();
    await expect(typingVisibleText(adminPage)).toBeVisible();
    await expect(targetText).toContainText("Bruno’s thread");
    await expectVerticalSeparation(mobileNavigation, targetText);
    await expectVerticalOverlap(targetText, typingVisibleText(adminPage));
    await expectTypingFits(adminPage);
    await attachScreenshot(adminPage, testInfo, "composer-thread-typing-narrow");
    await adminPage.setViewportSize({ width: 640, height: 900 });
    await attachScreenshot(adminPage, testInfo, "composer-thread-typing-medium");

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await floatingEditor(userPage).fill("");
    await expect(typingPanel(adminPage)).toHaveCount(0);
    await expectVerticalOverlap(mobileNavigation, targetText);
    await floatingEditor(userPage).pressSequentially("Typing again in the thread");
    await expect(typingAccessibleLabel(adminPage)).toHaveText(typingLabel);

    await postTarget(adminPage).click();
    await expect(typingVisibleText(adminPage)).toHaveCount(0);
    await expect(
      adminPage.locator("[data-permalink-ring]").locator('[aria-live="polite"]'),
    ).toHaveText(typingLabel);
  });

  test("preserves a draft across desktop and compact viewport sizes", async ({
    adminPage,
    post,
    thread,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });

    await adminPage.evaluate(() => localStorage.setItem("mode-watcher-mode", "light"));
    await post.navigateTo({ page: adminPage });
    await expect(adminPage.locator("html")).not.toHaveClass(/dark/u);

    const draft = "This draft survives responsive layout changes.";
    const editor = floatingEditor(adminPage);
    await editor.fill(draft);
    await openThreadTarget(adminPage, thread.rootReply.id);

    for (const viewport of [
      { width: 640, height: 900 },
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ]) {
      await adminPage.setViewportSize(viewport);
      await expect(floatingComposer(adminPage)).toBeVisible();
      await expect(editor).toContainText(draft);

      if (viewport.width === 390)
        await attachScreenshot(adminPage, testInfo, "floating-composer-mobile");
      if (viewport.width === 1280) {
        await attachScreenshot(adminPage, testInfo, "floating-composer-desktop");
        await attachScreenshot(adminPage, testInfo, "floating-composer-light");
        await editor.fill(
          Array.from({ length: 30 }, (_, index) => `Long draft line ${index + 1}`).join("\n"),
        );
        await editor.blur();
        await adminPage.mouse.move(0, 0);
        await expect(
          floatingComposer(adminPage).locator("[data-scroll-area-scrollbar]"),
        ).toBeVisible();
        await attachScreenshot(adminPage, testInfo, "floating-composer-scroll");
      }
    }
  });

  test("keeps a long draft and its controls reachable in a short mobile viewport", async ({
    adminPage,
    post,
    thread,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });
    await openThreadTarget(adminPage, thread.rootReply.id);
    const editor = floatingEditor(adminPage);
    const content = Array.from({ length: 30 }, (_, index) => `Draft line ${index + 1}`).join("\n");
    await editor.fill(content);
    await adminPage.setViewportSize({ width: 320, height: 268 });

    const composer = floatingComposer(adminPage);
    const controls = [
      composer
        .getByRole("navigation", { name: "Post navigation" })
        .getByRole("button")
        .filter({ visible: true }),
      threadTarget(adminPage),
      postTarget(adminPage),
      composer.getByRole("button", { name: "Attach file", exact: true }),
      composer.getByRole("button", { name: "Insert emoji", exact: true }),
      composer.getByTestId("sendReplyButton"),
    ];
    for (const control of controls) {
      await expect(control).toBeVisible();
      await expect
        .poll(() =>
          control.evaluate((element) => {
            const main = document.querySelector("#main-content");
            if (!(main instanceof HTMLElement)) return false;
            const mainBounds = main.getBoundingClientRect();
            const top =
              mainBounds.top + (Number.parseFloat(getComputedStyle(main).paddingTop) || 0);
            const bottom = Math.min(mainBounds.bottom, window.innerHeight);
            const bounds = element.getBoundingClientRect();
            const foreground = document.elementFromPoint(
              bounds.x + bounds.width / 2,
              bounds.y + bounds.height / 2,
            );
            return bounds.top >= top && bounds.bottom <= bottom && element.contains(foreground);
          }),
        )
        .toBe(true);
    }

    const viewport = composer.locator("[data-scroll-area-viewport]");
    await expect
      .poll(() => viewport.evaluate((element) => element.scrollHeight > element.clientHeight))
      .toBe(true);
    await viewport.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(0);
    await viewport.hover();
    await adminPage.mouse.wheel(0, 200);
    await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await attachScreenshot(adminPage, testInfo, "floating-composer-short-mobile");

    await adminPage.setViewportSize({ width: 1280, height: 900 });
    await expect(editor).toHaveText(content, { useInnerText: true });
    await expect(threadTarget(adminPage)).toBeVisible();
    await attachScreenshot(adminPage, testInfo, "floating-composer-long-draft-desktop");
  });

  test("fits the last reply above the measured composer with a sixteen-pixel thread gap", async ({
    adminPage,
    post,
    thread,
  }, testInfo) => {
    await post.navigateTo({ page: adminPage });
    await expect(adminPage.locator(`#reply-${thread.rootReply.id}`)).toBeVisible();
    await floatingEditor(adminPage).fill(
      Array.from({ length: 30 }, (_, index) => `Long draft line ${index + 1}`).join("\n"),
    );
    const composer = floatingComposer(adminPage);
    await expect
      .poll(async () => {
        await adminPage.locator("#main-content").evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        const lastReply = await adminPage.locator("[data-permalink-ring]").last().boundingBox();
        const controls = await composer.boundingBox();
        if (!(lastReply && controls)) return Number.POSITIVE_INFINITY;
        return Math.abs(controls.y - lastReply.y - lastReply.height - 16);
      })
      .toBeLessThanOrEqual(1);
    const scrollbar = composer.locator('[data-scroll-area-scrollbar][data-orientation="vertical"]');
    await expect(scrollbar).toBeVisible();
    const scrollbarBounds = await scrollbar.boundingBox();
    const sendBounds = await composer
      .getByRole("button", { name: "Send", exact: true })
      .boundingBox();
    if (!(scrollbarBounds && sendBounds)) throw new Error("Composer controls have no bounds");
    expect(sendBounds.y - scrollbarBounds.y - scrollbarBounds.height).toBeGreaterThanOrEqual(4);
    expect(sendBounds.y - scrollbarBounds.y - scrollbarBounds.height).toBeLessThanOrEqual(8);
    await attachScreenshot(adminPage, testInfo, "floating-composer-bottom-gap");
  });
});

const phoneTest = test.extend({
  adminContext: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    await use(context);
    await context.close();
  },
});

phoneTest(
  "keeps composer expansion hidden on portrait and landscape phones",
  async ({ adminPage, post }) => {
    await post.navigateTo({ page: adminPage });
    const composer = floatingComposer(adminPage);
    const content = Array.from({ length: 40 }, (_, index) => `Phone draft line ${index + 1}`).join(
      "\n",
    );
    await floatingEditor(adminPage).fill(content);
    await expect(
      composer.getByRole("button", { name: "Expand composer", exact: true }),
    ).toBeHidden();
    await adminPage.setViewportSize({ width: 844, height: 390 });
    await expect(
      composer.getByRole("button", { name: "Expand composer", exact: true }),
    ).toBeHidden();
    await expect(
      composer.getByRole("button", { name: "Collapse composer", exact: true }),
    ).toBeHidden();
    await expect(composer.locator(".composer-scroll-area")).toHaveCSS("transition-duration", "0s");
    await expect(floatingEditor(adminPage)).toHaveText(content, { useInnerText: true });
  },
);

phoneTest("attachment touch preserves the existing editor focus", async ({ adminPage, post }) => {
  await post.navigateTo({ page: adminPage });
  const editor = floatingEditor(adminPage);
  await fillEditor({
    locator: floatingComposer(adminPage),
    text: "Keep typing while choosing an attachment",
  });
  await expect(editor).toBeFocused();
  await editor.evaluate((element) => {
    element.setAttribute("data-blur-count", "0");
    element.addEventListener("blur", () => {
      element.setAttribute(
        "data-blur-count",
        String(Number(element.getAttribute("data-blur-count")) + 1),
      );
    });
  });
  const attachment = floatingComposer(adminPage).getByRole("button", {
    name: "Attach file",
    exact: true,
  });
  const [picker] = await Promise.all([adminPage.waitForEvent("filechooser"), attachment.tap()]);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveAttribute("data-blur-count", "0");
  await picker.setFiles([]);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText("Keep typing while choosing an attachment");

  await editor.evaluate((element) => element.blur());
  const [unfocusedPicker] = await Promise.all([
    adminPage.waitForEvent("filechooser"),
    attachment.tap(),
  ]);
  await expect(editor).not.toBeFocused();
  await unfocusedPicker.setFiles([]);
  await expect(editor).not.toBeFocused();
});

phoneTest(
  "thread pill touch preserves active editor focus without reopening an unfocused editor",
  async ({ adminPage, post, thread }) => {
    await adminPage.goto(`${post.url}#reply-${thread.rootReply.id}`);
    const row = adminPage.locator(`[data-vrow-key="${thread.rootReply.id}"]`);
    await row.getByRole("button", { name: /^(Reply|Reply to Thread)$/u }).tap();
    const editor = floatingEditor(adminPage);
    await editor.fill("Keep this draft focused");
    await expect(editor).toBeFocused();
    await editor.evaluate((element) => {
      element.setAttribute("data-blur-count", "0");
      element.addEventListener("blur", () => {
        element.setAttribute(
          "data-blur-count",
          String(Number(element.getAttribute("data-blur-count")) + 1),
        );
      });
    });

    await threadTarget(adminPage).tap();
    await expect(editor).toBeFocused();
    await expect(editor).toHaveAttribute("data-blur-count", "0");
    await expect(editor).toHaveText("Keep this draft focused");
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();

    await row
      .getByText("The thread target should remain available after navigation.", { exact: true })
      .tap();
    await expect(editor).not.toBeFocused();
    await threadTarget(adminPage).tap();
    await expect(editor).not.toBeFocused();
    await expect(adminPage.getByTestId("mobile-app-header")).toBeVisible();

    await editor.tap();
    await expect(editor).toBeFocused();
    await editor.evaluate((element) => element.setAttribute("data-blur-count", "0"));
    await postTarget(adminPage).tap();
    await expect(editor).toBeFocused();
    await expect(editor).toHaveAttribute("data-blur-count", "0");
    await expect(threadTarget(adminPage)).toBeHidden();
  },
);
