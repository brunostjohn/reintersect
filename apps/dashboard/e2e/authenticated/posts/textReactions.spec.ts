import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  clickEmojiPickerButton,
  clickTextHighlightIn,
  createCircle,
  createPost,
  highlightedTextIn,
  selectTextIn,
  type TestCircle,
  test,
} from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const POST_CONTENT = "The quick brown fox jumps over the lazy dog";
const SELECTED_TEXT = "brown fox";
const EMOJI = "👍";

const postBody = (page: Page) => page.locator('[data-anchor-kind="post"]');

const postChip = (page: Page) =>
  page.locator("svelte=PostView").getByRole("button", { name: new RegExp(EMOJI) });

const reactFromToolbar = async (page: Page) => {
  await selectTextIn({ page, locator: postBody(page), text: SELECTED_TEXT });

  const react = page.getByRole("button", { name: "React to the selected text" });
  await expect(react).toBeVisible();
  await react.click();
  await clickEmojiPickerButton(page, EMOJI);

  await expect(postChip(page)).toBeVisible();
  await expect(postChip(page)).toContainText("1");
};

const expectHoverCardLists = async (page: Page) => {
  await expect(async () => {
    await clickTextHighlightIn({ page, locator: postBody(page) });
    await expect(page.getByRole("img", { name: `You reacted with ${EMOJI}` })).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
};

test.describe("Reacting to part of a post", () => {
  let circle: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(() => circle.deleteCircle());

  test("the selection toolbar reacts to the selected words", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await reactFromToolbar(adminPage);
    await expect
      .poll(() => highlightedTextIn({ locator: postBody(adminPage) }))
      .toBe(SELECTED_TEXT);
    await expectHoverCardLists(adminPage);
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("the context menu reacts to the selected words", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    const rect = await selectTextIn({
      page: adminPage,
      locator: postBody(adminPage),
      text: SELECTED_TEXT,
    });
    await adminPage.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2, {
      button: "right",
    });
    await adminPage.getByRole("menuitem", { name: "React to this…" }).click();
    await clickEmojiPickerButton(adminPage, EMOJI);

    await expect(postChip(adminPage)).toBeVisible();
    await expect
      .poll(() => highlightedTextIn({ locator: postBody(adminPage) }))
      .toBe(SELECTED_TEXT);
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("the reaction follows its words through an edit", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await reactFromToolbar(adminPage);
    await awaitServerMutations(adminPage);

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditPostEditor").first();
    const contentEditor = editor.locator("[contenteditable]").filter({ hasText: POST_CONTENT });
    await expect(contentEditor).toBeVisible();
    await contentEditor.click();
    await contentEditor.evaluate((element) => {
      const paragraph = element.querySelector("p")?.firstChild;
      if (!paragraph) throw new Error("The post editor has no text");

      document.getSelection()?.collapse(paragraph, 0);
    });
    await adminPage.keyboard.type("A new opening line");
    await adminPage.keyboard.press("Enter");
    await editor.getByRole("button", { name: "Save" }).click();

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.getByTestId("postContent").getByText("A new opening line"),
    ).toBeVisible();
    await awaitServerMutations(adminPage);

    await expect
      .poll(() => highlightedTextIn({ locator: postBody(adminPage) }))
      .toBe(SELECTED_TEXT);
    await expectHoverCardLists(adminPage);

    await post.deletePost();
  });

  test("clicking my pressed chip removes the text reaction", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await reactFromToolbar(adminPage);
    await awaitServerMutations(adminPage);

    await expect(postChip(adminPage)).toHaveAttribute("aria-pressed", "true");
    await postChip(adminPage).click();

    await expect(postChip(adminPage)).not.toBeVisible();
    await expect.poll(() => highlightedTextIn({ locator: postBody(adminPage) })).toBeNull();
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("a touch selection on a phone never shows the toolbar", async ({
    browser,
    workspaceActors,
  }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      await post.navigateTo({ page });

      const body = postBody(page);
      await body.scrollIntoViewIfNeeded();
      const box = await body.boundingBox();
      if (!box) throw new Error("The post body has no box");

      await page.touchscreen.tap(box.x + 4, box.y + box.height / 2);
      await body.evaluate((element, text) => {
        const node = element.querySelector("p")?.firstChild;
        if (!(node instanceof Text)) throw new Error("The post body has no text");

        const start = node.data.indexOf(text);
        document.getSelection()?.setBaseAndExtent(node, start, node, start + text.length);
      }, SELECTED_TEXT);

      await expect
        .poll(() => page.evaluate(() => document.getSelection()?.toString() ?? ""))
        .toBe(SELECTED_TEXT);
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }),
      );
      await expect(page.getByRole("button", { name: "React to the selected text" })).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Reply quoting the selected text" }),
      ).toHaveCount(0);
      await awaitServerMutations(page);
    } finally {
      await context.close();
      await post.deletePost();
    }
  });
});
