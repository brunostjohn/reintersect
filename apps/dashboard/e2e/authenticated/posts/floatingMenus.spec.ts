import { expect, type Locator, type Page } from "@playwright/test";
import {
  createCircle,
  createCommentThread,
  createPost,
  doubleClickFirstEditorWord,
  expectFloatingMenuInView,
  isolatedTest,
  type TestCircle,
} from "$e2e/fixtures";
import { makeComment } from "$e2e/fixtures/comments";

interface FloatingMenuWorkerFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<Record<never, never>, FloatingMenuWorkerFixtures>({
  circle: [
    async ({ workspaceActors }, use) => {
      const circle = await createCircle({
        kind: "posts",
        organizationId: workspaceActors.workspace.id,
        ownerMemberId: workspaceActors.admin.memberId,
        members: [{ memberId: workspaceActors.user.memberId }],
      });
      await use(circle);
      await circle.deleteCircle();
    },
    { scope: "worker" },
  ],
});

const mockMentionSearch = (page: Page, member: { id: string; name: string; subtitle: string }) =>
  page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 1,
        hits: [
          {
            ...member,
            _federation: {
              indexUid: "members",
              queriesPosition: 0,
              weightedRankingScore: 1,
            },
          },
        ],
        limit: 20,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );

interface EditorMenuOptions {
  page: Page;
  editor: Locator;
  outside: Locator;
  outsideClick?: () => Promise<void>;
}

const clickViewportBottomRight = async (page: Page) => {
  const point = await page.evaluate(() => ({
    x: window.innerWidth - 24,
    y: window.innerHeight - 24,
  }));

  await page.mouse.click(point.x, point.y);
};

const replaceEditorText = async (editor: Locator, text: string) => {
  await editor.click();
  await editor.press("ControlOrMeta+a");
  await editor.fill(text);
  await expect(editor).toHaveText(text);
};

const expectEditorMenusInView = async ({
  page,
  editor,
  outside,
  outsideClick,
}: EditorMenuOptions) => {
  await replaceEditorText(editor, "Floating menu visibility");
  await doubleClickFirstEditorWord(editor);

  const toolbar = page.getByRole("toolbar", { name: "Text formatting" });
  await expectFloatingMenuInView(toolbar);
  await page.keyboard.press("Escape");
  await expect(toolbar).not.toBeVisible();

  await doubleClickFirstEditorWord(editor);
  await expectFloatingMenuInView(toolbar);

  await expect(outside).toBeVisible();
  if (outsideClick) {
    await outsideClick();
  } else {
    await outside.click();
  }
  await expect(toolbar).not.toBeVisible();

  await replaceEditorText(editor, "@visible");

  const mentionMenu = page.getByLabel("Mention suggestions");
  await expectFloatingMenuInView(mentionMenu);
  await page.keyboard.press("Escape");
  await expect(mentionMenu).not.toBeVisible();

  await replaceEditorText(editor, "/");

  const slashMenu = page.getByRole("menu", { name: "Block commands" });
  await expectFloatingMenuInView(slashMenu);
  await page.keyboard.press("Escape");
  await expect(slashMenu).not.toBeVisible();

  await replaceEditorText(editor, ":rocket");

  const emojiMenu = page.getByLabel("Emoji suggestions");
  await expectFloatingMenuInView(emojiMenu);
  await page.keyboard.press("Escape");
  await expect(emojiMenu).not.toBeVisible();
};

const expectBubbleMenuStaysFixed = async (toolbar: Locator) => {
  const movement = await toolbar.evaluate(async (element) => {
    const mainContent = document.getElementById("main-content");
    if (!mainContent) throw new Error("main-content missing");

    const startScrollTop = mainContent.scrollTop;
    const startToolbarTop = element.getBoundingClientRect().top;
    const scrollStep = startScrollTop >= 64 ? -6 : 6;

    const toolbarTop = await Array.from({ length: 8 }).reduce<Promise<number>>(
      async (pendingTop) => {
        await pendingTop;
        mainContent.scrollBy({ top: scrollStep });
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        return element.getBoundingClientRect().top;
      },
      Promise.resolve(startToolbarTop),
    );

    return {
      scrollDelta: mainContent.scrollTop - startScrollTop,
      toolbarDelta: toolbarTop - startToolbarTop,
    };
  });

  expect(Math.abs(movement.scrollDelta)).toBeGreaterThan(24);
  expect(Math.abs(movement.toolbarDelta)).toBeLessThanOrEqual(2);
};

const openSubreplyComposer = async (page: Page, replyText: string) => {
  const reply = page.locator('[id*="-subreply-"]').filter({ hasText: replyText }).first();
  await expect(reply).toBeVisible({ timeout: 20_000 });
  await reply.hover();
  const replyButton = reply
    .getByRole("button")
    .filter({ has: page.locator(".lucide-reply") })
    .first();
  await expect(replyButton).toBeVisible();
  await replyButton.click();

  const composer = page.getByTestId("post-floating-composer");
  const editor = composer.getByRole("textbox");
  await expect(editor).toBeFocused({ timeout: 10_000 });
  return editor;
};

test.describe("floating editor menus", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ adminPage, workspaceActors }) => {
    await mockMentionSearch(adminPage, {
      id: workspaceActors.user.memberId,
      name: "Visible Person",
      subtitle: workspaceActors.user.subtitle,
    });
  });

  test("post composer keeps floating menus in view", async ({ adminPage, circle }) => {
    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const editor = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: dialog,
      outsideClick: async () => {
        const bounds = await dialog.boundingBox();
        if (!bounds) throw new Error("Composer dialog has no bounds");

        await adminPage.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height - 16);
      },
    });
  });

  test("reply composer keeps floating menus in view", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Reply floating menus",
      content: "Reply composer menu fixture",
    });

    await post.navigateTo({ page: adminPage });
    const editor = adminPage.getByTestId("post-floating-composer").getByRole("textbox");
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: adminPage.locator("body"),
      outsideClick: () => clickViewportBottomRight(adminPage),
    });
  });

  test("reply composer bubble menu stays fixed during continuous scrolling", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Bubble menu scroll tracking",
      content: Array.from(
        { length: 160 },
        (_, index) => `Scrollable post content ${index + 1}`,
      ).join(" "),
    });

    await post.navigateTo({ page: adminPage });
    const editor = adminPage.getByTestId("post-floating-composer").getByRole("textbox");
    await replaceEditorText(editor, "Floating toolbar follows scrolling");
    await doubleClickFirstEditorWord(editor);

    const toolbar = adminPage.getByRole("toolbar", { name: "Text formatting" });
    await expectFloatingMenuInView(toolbar);
    await expectBubbleMenuStaysFixed(toolbar);
  });

  test("subreply composer keeps floating menus in view", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Subreply floating menus",
      content: "Subreply composer menu fixture",
    });
    const { subreply } = await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
    });

    await post.navigateTo({ page: adminPage });
    const editor = await openSubreplyComposer(adminPage, subreply.content);
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: adminPage
        .getByTestId("postTitle")
        .getByText("Subreply floating menus", { exact: true }),
    });
  });

  test("post edit composer keeps floating menus in view", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Post edit floating menus",
      content: "Post edit menu fixture",
    });

    await post.navigateTo({ page: adminPage });
    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editPost = adminPage.locator("svelte=EditPostEditor").first();
    const editor = editPost.locator("[contenteditable]").last();
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: adminPage.locator("body"),
      outsideClick: () => clickViewportBottomRight(adminPage),
    });
  });

  test("suggestion menus close when focus moves to another editor", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Suggestion focus ownership",
      content: "Suggestion focus fixture",
    });

    await post.navigateTo({ page: adminPage });
    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const postEditor = adminPage
      .locator("svelte=EditPostEditor")
      .first()
      .locator("[contenteditable]")
      .last();
    const replyEditor = adminPage.getByTestId("post-floating-composer").getByRole("textbox");

    await replyEditor.fill("@visible");
    await expect(adminPage.getByLabel("Mention suggestions")).toBeVisible();
    await postEditor.click();
    await expect(adminPage.getByLabel("Mention suggestions")).not.toBeVisible();

    await postEditor.fill("/");
    await expect(adminPage.getByRole("menu", { name: "Block commands" })).toBeVisible();
    await replyEditor.click();
    await expect(adminPage.getByRole("menu", { name: "Block commands" })).not.toBeVisible();

    await replyEditor.fill(":rocket");
    await expect(adminPage.getByLabel("Emoji suggestions")).toBeVisible();
    await postEditor.click();
    await expect(adminPage.getByLabel("Emoji suggestions")).not.toBeVisible();
  });

  test("reply edit composer keeps floating menus in view", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Reply edit floating menus",
      content: "Reply edit menu fixture",
    });

    await post.navigateTo({ page: adminPage });
    const { content: replyText } = await makeComment({ page: adminPage });
    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: replyText }).first();
    await reply.hover();
    await reply.getByRole("button", { name: "Edit", exact: true }).click();

    const editor = adminPage
      .locator("svelte=EditCommentEditor")
      .first()
      .locator("[contenteditable]");
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: adminPage
        .getByTestId("postTitle")
        .getByText("Reply edit floating menus", { exact: true }),
    });
  });

  test("subreply edit composer keeps floating menus in view", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Subreply edit floating menus",
      content: "Subreply edit menu fixture",
    });
    const { subreply: subreplyFixture } = await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
    });

    await post.navigateTo({ page: adminPage });
    const subreply = adminPage
      .locator('[id*="-subreply-"]')
      .filter({ hasText: subreplyFixture.content })
      .first();
    await subreply.hover();
    await subreply.getByRole("button", { name: "Edit", exact: true }).click();

    const editor = adminPage
      .locator("svelte=EditCommentEditor")
      .first()
      .locator("[contenteditable]");
    await expectEditorMenusInView({
      page: adminPage,
      editor,
      outside: adminPage
        .getByTestId("postTitle")
        .getByText("Subreply edit floating menus", { exact: true }),
    });
  });
});
