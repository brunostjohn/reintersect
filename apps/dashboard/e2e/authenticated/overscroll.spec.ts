import type { Editor } from "@tiptap/core";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  conversationWith,
  createCircle,
  createPost,
  dmComposer,
  dmThread,
  openCircleComposer,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import {
  chatComposer,
  chatStream,
  circleChatTest,
  composerTextbox,
  openCircleChat,
} from "$e2e/fixtures/circleChat";

interface OverscrollFixtures {
  postCircle: TestCircle;
  post: TestPost;
}

const test = circleChatTest.extend<OverscrollFixtures>({
  postCircle: async ({ cleanupAfterPages, workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    cleanupAfterPages.push(circle.deleteCircle);
    await use(circle);
  },
  post: async ({ postCircle, workspaceActors }, use) => {
    await use(
      await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle: postCircle,
      }),
    );
  },
});

const LONG_DRAFT = Array.from(
  { length: 40 },
  () => "A long draft scrolls inside the editor without moving the surrounding conversation.",
).join("\n");

const expectOverscrollPolicy = async (scroller: Locator, policy: "none" | "contain") => {
  await expect(scroller).toHaveCSS("overscroll-behavior-x", policy);
  await expect(scroller).toHaveCSS("overscroll-behavior-y", policy);
};

const expectShellOverscroll = async (page: Page) => {
  await expectOverscrollPolicy(page.locator("html"), "none");
  await expectOverscrollPolicy(page.locator("body"), "none");
  await expectOverscrollPolicy(page.locator("#main-content"), "contain");
};

interface DraftScrollingOptions {
  page: Page;
  editor: Locator;
  viewport: Locator;
  contentScroller: Locator;
}

interface BoundaryWheelOptions {
  page: Page;
  viewport: Locator;
  contentScroller: Locator;
  deltaY: number;
}

const expectBoundaryWheelContained = async ({
  page,
  viewport,
  contentScroller,
  deltaY,
}: BoundaryWheelOptions) => {
  const draftTop = await viewport.evaluate((element) => element.scrollTop);
  const contentTop = await contentScroller.evaluate((element) => element.scrollTop);
  await viewport.hover();
  await page.mouse.wheel(0, deltaY);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

  await expect(viewport).toHaveJSProperty("scrollTop", draftTop);
  await expect(contentScroller).toHaveJSProperty("scrollTop", contentTop);
  expect(await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }))).toEqual({
    x: 0,
    y: 0,
  });
};

const expectDraftScrolling = async ({
  page,
  editor,
  viewport,
  contentScroller,
}: DraftScrollingOptions) => {
  await expect(editor).toBeVisible();
  await expect(editor).toHaveText("");
  await expectOverscrollPolicy(viewport, "none");
  await expectOverscrollPolicy(contentScroller, "contain");
  await expectBoundaryWheelContained({ page, viewport, contentScroller, deltaY: -240 });
  await expectBoundaryWheelContained({ page, viewport, contentScroller, deltaY: 240 });

  await editor.fill(LONG_DRAFT);
  await editor.evaluate((element) => element.blur());
  await expectOverscrollPolicy(viewport, "none");
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(0);

  await viewport.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }));
  await expect(viewport).toHaveJSProperty("scrollTop", 0);
  await expectBoundaryWheelContained({ page, viewport, contentScroller, deltaY: -240 });
  await viewport.hover();
  const contentScrollTop = await contentScroller.evaluate((element) => element.scrollTop);
  await page.mouse.wheel(0, 240);
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(contentScroller).toHaveJSProperty("scrollTop", contentScrollTop);
  await expect
    .poll(() => page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })))
    .toEqual({ x: 0, y: 0 });

  await viewport.evaluate((element) =>
    element.scrollTo({ top: element.scrollHeight, behavior: "instant" }),
  );
  await expectBoundaryWheelContained({ page, viewport, contentScroller, deltaY: 240 });
};

test.describe("Web shell and composer overscroll", () => {
  for (const width of [390, 1280]) {
    test(`DM composer keeps empty and long drafts overscroll-free at ${width}px`, async ({
      adminPage: page,
      workspaceActors,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
      await expectShellOverscroll(page);

      const composer = dmComposer(page);
      await expectDraftScrolling({
        page,
        editor: composer.getByRole("textbox"),
        viewport: composer.locator("[data-scroll-area-viewport]"),
        contentScroller: dmThread(page),
      });
    });

    test(`circle chat composer keeps empty and long drafts overscroll-free at ${width}px`, async ({
      adminPage: page,
      chatCircle,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openCircleChat({ page, circle: chatCircle });
      await expectShellOverscroll(page);

      const composer = chatComposer(page);
      await expectDraftScrolling({
        page,
        editor: composerTextbox(composer),
        viewport: composer.locator("[data-scroll-area-viewport]"),
        contentScroller: chatStream(page),
      });
    });
  }

  test("desktop post composer suppresses overscroll on its viewport and outer scroller", async ({
    adminPage: page,
    postCircle,
  }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await postCircle.navigateTo({ page });
    await openCircleComposer(page);

    const frame = page.locator("svelte=ComposerFrame").first();
    const contentEditor = page.getByTestId("contentEditor");
    const viewport = frame.locator("[data-scroll-area-viewport]").filter({ has: contentEditor });
    await expectOverscrollPolicy(frame, "none");
    await expectDraftScrolling({
      page,
      editor: contentEditor.getByRole("textbox"),
      viewport,
      contentScroller: page.locator("#main-content"),
    });
    await expectOverscrollPolicy(frame, "none");
  });

  test("desktop reply composer suppresses overscroll without disabling draft scrolling", async ({
    adminPage: page,
    post,
  }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await post.navigateTo({ page });

    const composer = page.getByTestId("post-floating-composer");
    await expectDraftScrolling({
      page,
      editor: composer.getByRole("textbox"),
      viewport: composer.locator("[data-scroll-area-viewport]"),
      contentScroller: page.locator("#main-content"),
    });
  });

  test("wide tables and unwrapped code keep horizontal overscroll inside the post composer", async ({
    adminPage: page,
    postCircle,
  }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await postCircle.navigateTo({ page });
    await openCircleComposer(page);

    const editor = page.getByTestId("contentEditor").getByRole("textbox");
    await editor.evaluate((element) => {
      const tiptap = (element as HTMLElement & { editor: Editor }).editor;
      tiptap.commands.setContent({
        type: "doc",
        content: [
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: Array.from({ length: 8 }, (_, index) => ({
                  type: "tableCell",
                  attrs: { colwidth: [240] },
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: `Column ${index + 1}` }] },
                  ],
                })),
              },
            ],
          },
          { type: "codeBlock", content: [{ type: "text", text: "a_long_identifier_".repeat(80) }] },
          ...Array.from({ length: 40 }, () => ({
            type: "paragraph",
            content: [
              { type: "text", text: "Keep the draft vertically scrollable over rich content." },
            ],
          })),
        ],
      });
    });

    const viewport = page.locator("[data-scroll-area-viewport]").filter({ has: editor });
    const main = page.locator("#main-content");
    const mainTop = await main.evaluate((element) => element.scrollTop);
    for (const selector of [".tableWrapper", "pre"]) {
      const scroller = editor.locator(selector);
      await viewport.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }));
      await expect(scroller).toHaveCSS("overscroll-behavior-x", "none");
      await expect(scroller).toHaveCSS("overscroll-behavior-y", "auto");
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollWidth - element.clientWidth))
        .toBeGreaterThan(0);
      await scroller.hover();
      await page.mouse.wheel(240, 0);
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0);
      await page.mouse.wheel(0, 240);
      await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await expect(main).toHaveJSProperty("scrollTop", mainTop);
    }
  });
});
