import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { type Browser, devices, expect, type Locator, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  connectFixtureModelAuth,
  conversationWith,
  createCircle,
  createCommentThread,
  createPost,
  dmComposer,
  isolatedTest,
  sendMessage,
  shortId,
} from "$e2e/fixtures";

const test = isolatedTest;

const KEYBOARD_INSET = 300;
const IPHONE = devices["iPhone 13"];
const VIEWPORT = { width: 390, height: 844 };
const WRAPPING_TEXT =
  "This message keeps growing word by word until it comfortably wraps onto a second line on a phone";

interface KeyboardWindow {
  __setKeyboardInset: (inset: number) => void;
  __setVisualViewportOffsetTop: (offsetTop: number) => void;
}

interface MobileKeyboardContextOptions {
  browser: Browser;
  workspaceActors: WorkspaceActors;
  run: (page: Page) => Promise<void>;
}

const withMobileKeyboardContext = async ({
  browser,
  workspaceActors,
  run,
}: MobileKeyboardContextOptions) => {
  const context = await browser.newContext({
    baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
    deviceScaleFactor: IPHONE.deviceScaleFactor,
    hasTouch: IPHONE.hasTouch,
    isMobile: IPHONE.isMobile,
    screen: VIEWPORT,
    reducedMotion: "no-preference",
    storageState: workspaceActors.adminStorageState,
    userAgent: IPHONE.userAgent,
    viewport: VIEWPORT,
  });
  await context.addInitScript(() => {
    const listeners = {
      resize: new Set<EventListener>(),
      scroll: new Set<EventListener>(),
    };
    const viewport = {
      offsetTop: 0,
      offsetLeft: 0,
      width: window.innerWidth,
      height: window.innerHeight,
      scale: 1,
      pageTop: 0,
      pageLeft: 0,
      onresize: null,
      onscroll: null,
      addEventListener: (type: string, listener: EventListener) => {
        if (type === "resize" || type === "scroll") listeners[type].add(listener);
      },
      removeEventListener: (type: string, listener: EventListener) => {
        if (type === "resize" || type === "scroll") listeners[type].delete(listener);
      },
      dispatchEvent: () => true,
    };
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    Object.defineProperty(window, "__setKeyboardInset", {
      value: (inset: number) => {
        viewport.height = window.innerHeight - inset;
        const event = new Event("resize");
        for (const listener of listeners.resize) listener.call(viewport, event);
      },
    });
    Object.defineProperty(window, "__setVisualViewportOffsetTop", {
      value: (offsetTop: number) => {
        viewport.offsetTop = offsetTop;
        const event = new Event("scroll");
        for (const listener of listeners.scroll) listener.call(viewport, event);
      },
    });
  });
  const page = await context.newPage();

  try {
    await run(page);
  } finally {
    await context.close();
  }
};

const openKeyboard = (page: Page) =>
  page.evaluate(
    (inset) => (window as unknown as KeyboardWindow).__setKeyboardInset(inset),
    KEYBOARD_INSET,
  );

const panVisualViewport = (page: Page, offsetTop: number) =>
  page.evaluate(
    (nextOffsetTop) =>
      (window as unknown as KeyboardWindow).__setVisualViewportOffsetTop(nextOffsetTop),
    offsetTop,
  );

interface TypeCollectingElementBottomsOptions {
  editor: Locator;
  element: Locator;
  characters: string;
}

const typeCollectingElementBottoms = async ({
  editor,
  element,
  characters,
}: TypeCollectingElementBottomsOptions) => {
  const bottoms: number[] = [];
  for (const character of characters) {
    await editor.pressSequentially(character);
    const box = await element.boundingBox();
    expect(box).not.toBeNull();
    if (box) bottoms.push(box.y + box.height);
  }
  return bottoms;
};

const expectSteady = (tops: number[]) => {
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
};

const expectComposerBottomSteady = async (composer: Locator, interact: () => Promise<void>) => {
  const [bottoms] = await Promise.all([
    composer.evaluate(async (element) => {
      const samples: number[] = [];
      for (const _frame of Array.from({ length: 24 })) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        samples.push(element.getBoundingClientRect().bottom);
      }
      return samples;
    }),
    interact(),
  ]);
  expectSteady(bottoms);
};

interface PanComposerOptions {
  page: Page;
  composer: Locator;
  editor: Locator;
  expectedBottom: number;
}

const panEmptyAndPopulatedComposer = async ({
  page,
  composer,
  editor,
  expectedBottom,
}: PanComposerOptions) => {
  for (const draft of ["", "A stable draft"]) {
    await editor.fill(draft);
    for (const offsetTop of [0, 150, 300, 0]) {
      await panVisualViewport(page, offsetTop);
      await expect(page.locator("body")).toHaveCSS(
        "transform",
        `matrix(1, 0, 0, 1, 0, ${offsetTop})`,
      );
      await expect
        .poll(() =>
          composer.evaluate(
            (element) =>
              element.getBoundingClientRect().bottom - document.body.getBoundingClientRect().top,
          ),
        )
        .toBeCloseTo(expectedBottom, 0);
      await expect(page.locator("#main-content")).toHaveJSProperty("scrollTop", 0);
    }
  }
};

const swipeEmptyComposer = async (page: Page, editor: Locator) => {
  const session = await page.context().newCDPSession(page);
  const box = await editor.boundingBox();
  if (!box) throw new Error("Empty composer must be visible");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  for (const distance of [-64, 64]) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + distance * fraction }],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await session.detach();
};

const caretBottom = (editor: Locator) =>
  editor.evaluate((element) => {
    const selection = window.getSelection();
    if (!(selection && selection.rangeCount > 0 && element.contains(selection.focusNode))) {
      return Number.POSITIVE_INFINITY;
    }

    const range = selection.getRangeAt(0);
    const rects = range.getClientRects();
    const rect = rects.item(rects.length - 1);
    return rect?.bottom ?? range.getBoundingClientRect().bottom;
  });

test.describe("Mobile keyboard typing stability", () => {
  test("downward composer swipes dismiss focus without dragging the page or interrupting draft scrolling", async ({
    browser,
    browserName,
    workspaceActors,
  }, testInfo) => {
    test.skip(browserName !== "chromium", "Native touch dispatch requires Chromium CDP");
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Touch reply ${shortId()}`,
    });

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await post.navigateTo({ page });
          const composer = page.getByTestId("post-floating-composer");
          const editor = composer.getByRole("textbox");
          const viewport = composer.locator("[data-scroll-area-viewport]");
          const main = page.locator("#main-content");
          const session = await page.context().newCDPSession(page);
          const swipe = async (
            target: Locator,
            { distance, diagonalStart = false }: { distance: number; diagonalStart?: boolean },
          ) => {
            await target.tap({ trial: true });
            const box = await target.boundingBox();
            if (!box) throw new Error("Swipe target must be visible");
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            await session.send("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [{ x, y }],
            });
            if (diagonalStart) {
              await session.send("Input.dispatchTouchEvent", {
                type: "touchMove",
                touchPoints: [{ x: x + 12, y: y + 2 }],
              });
              await page.evaluate(
                () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
              );
            }
            for (const fraction of [0.2, 0.4, 0.6, 0.8, 1]) {
              await session.send("Input.dispatchTouchEvent", {
                type: "touchMove",
                touchPoints: [{ x: x + (diagonalStart ? 12 : 0), y: y + distance * fraction }],
              });
              await page.evaluate(
                () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
              );
            }
            await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          };

          try {
            const draft = "Keep this draft after dismissing the keyboard";
            await editor.click();
            await editor.fill(draft);
            await openKeyboard(page);
            const pageScroll = await main.evaluate((element) => element.scrollTop);
            await swipe(composer.locator(".composer-toolbar-space"), {
              distance: 48,
              diagonalStart: true,
            });
            await expect(editor).not.toBeFocused();
            await expect(editor).toHaveText(draft);
            expect(await main.evaluate((element) => element.scrollTop)).toBe(pageScroll);
            expect(await page.evaluate(() => window.scrollY)).toBe(0);

            await editor.fill(Array.from({ length: 16 }, () => WRAPPING_TEXT).join("\n"));
            await expect(composer.locator("[data-scroll-area-scrollbar]")).toBeVisible();
            await expect(editor).toBeFocused();
            await viewport.evaluate((element) => {
              element.scrollTop = 0;
            });
            await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(0);
            await Promise.all([
              viewport.evaluate(
                (element) =>
                  new Promise<void>((resolve) => {
                    element.addEventListener("scrollend", () => resolve(), { once: true });
                  }),
              ),
              swipe(viewport, { distance: -64 }),
            ]);
            await expect(editor).toBeFocused();
            await expect
              .poll(() => viewport.evaluate((element) => element.scrollTop))
              .toBeGreaterThan(0);
            await editor.press("ControlOrMeta+Home");
            await viewport.evaluate((element) => {
              element.scrollTop = 0;
            });
            await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(0);
            await swipe(viewport, { distance: 48, diagonalStart: true });
            await expect(editor).not.toBeFocused();
            await expect(editor).toContainText(WRAPPING_TEXT);
            expect(await main.evaluate((element) => element.scrollTop)).toBe(pageScroll);
            expect(await page.evaluate(() => window.scrollY)).toBe(0);
            await page.screenshot({
              path: testInfo.outputPath("mobile-reply-after-downward-swipe.png"),
            });
          } finally {
            await session.detach();
          }
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });

  test("composers respect safe areas without stacking them above the keyboard", async ({
    browser,
    browserName,
    workspaceActors,
  }) => {
    test.skip(browserName !== "chromium", "Safe-area inset emulation requires Chromium CDP");
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          const session = await page.context().newCDPSession(page);
          await session.send("Emulation.setSafeAreaInsetsOverride", {
            insets: { top: 47, bottom: 34, left: 20, right: 12 },
          });
          await post.navigateTo({ page });
          const reply = page.getByTestId("post-floating-composer");
          await expect(reply).toBeVisible();
          await expect(page.getByTestId("mobile-app-header")).toHaveCSS("padding-top", "47px");
          await expect(page.locator("#main-content")).toHaveCSS("padding-top", "103px");
          const sidebarTrigger = page.getByRole("button", { name: "Toggle Sidebar", exact: true });
          await sidebarTrigger.click();
          await expect(
            page.locator('[data-sidebar="sidebar"][data-mobile="true"] > div').last(),
          ).toHaveCSS("padding-top", "47px");
          await page.keyboard.press("Escape");
          await expect(page.locator('[data-sidebar="sidebar"][data-mobile="true"]')).toHaveCount(0);
          await expect(sidebarTrigger).toBeFocused();
          await expect(reply.locator("..")).toHaveCSS("padding-bottom", "34px");
          await reply.getByRole("textbox").tap();
          await openKeyboard(page);
          await expect(reply.locator("..")).toHaveCSS("padding-bottom", "0px");
          await expect(page.locator("#main-content")).toHaveCSS("padding-top", "103px");
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));

          await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
          const dm = dmComposer(page);
          await expect(dm).toBeVisible();
          await expect(dm.locator("..")).toHaveCSS("padding-bottom", "34px");
          await dm.getByRole("textbox").tap();
          await openKeyboard(page);
          await expect(dm.locator("..")).toHaveCSS("padding-bottom", "8px");
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));

          await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
          await page.goto("/agents");
          const agent = page.getByRole("region", { name: "Message composer", exact: true });
          await expect(agent).toBeVisible();
          await expect(agent).toHaveCSS("padding-bottom", "34px");
          await agent.getByRole("textbox").tap();
          await openKeyboard(page);
          await expect(agent).toHaveCSS("padding-bottom", "12px");
          await page.evaluate(() =>
            (window as unknown as KeyboardWindow).__setVisualViewportOffsetTop(300),
          );
          await expect(agent).toHaveCSS("padding-bottom", "12px");
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });

  test("mobile reply expands without moving its bottom edge and keeps drafts open", async ({
    browser,
    workspaceActors,
  }, testInfo) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Compact mobile reply ${shortId()}`,
    });

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await post.navigateTo({ page });
          const composer = page.getByTestId("post-floating-composer");
          const editor = composer.getByRole("textbox");
          const emoji = composer.getByRole("button", { name: "Insert emoji", exact: true });
          const send = composer.getByTestId("sendReplyButton");
          await expect(emoji).toBeHidden();
          await expect(composer.getByRole("button", { name: "Attach file" })).toBeVisible();
          await expect(send).toBeHidden();
          const editorCenter = await editor.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            return bounds.top + bounds.height / 2;
          });

          await expect
            .poll(() =>
              composer.getByRole("button", { name: "Attach file" }).evaluate((element) => {
                const bounds = element.getBoundingClientRect();
                return bounds.top + bounds.height / 2;
              }),
            )
            .toBeCloseTo(editorCenter, 0);
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-compact.png") });
          const editorNode = await editor.elementHandle();

          for (const inset of [300, 360, 300]) {
            await editor.tap();
            await expect(editor).toBeFocused();
            await expect(emoji).toBeVisible();
            await expect(send).toBeVisible();
            const sendBounds = await composer
              .getByRole("button", { name: "Send", exact: true })
              .boundingBox();
            const emojiBounds = await emoji.boundingBox();
            if (!(sendBounds && emojiBounds)) throw new Error("Composer actions have no bounds");
            await page.touchscreen.tap(
              (emojiBounds.x + emojiBounds.width + sendBounds.x) / 2,
              sendBounds.y + sendBounds.height / 2,
            );
            await expect(editor).toBeFocused();
            await expect(emoji).toBeVisible();
            await expect
              .poll(() => composer.evaluate((element) => element.getBoundingClientRect().bottom))
              .toBeCloseTo(VIEWPORT.height, 0);
            await page.evaluate(
              (value) => (window as unknown as KeyboardWindow).__setKeyboardInset(value),
              inset,
            );
            await expect
              .poll(() =>
                composer.evaluate((element) => {
                  const visibleViewport = window.visualViewport;
                  return Math.abs(
                    element.getBoundingClientRect().bottom -
                      ((visibleViewport?.offsetTop ?? 0) + (visibleViewport?.height ?? 0)),
                  );
                }),
              )
              .toBeLessThanOrEqual(1);
            await expectComposerBottomSteady(composer, () =>
              editor.fill(`${WRAPPING_TEXT}\n${WRAPPING_TEXT}`),
            );
            await editor.blur();
            await expect(editor).not.toBeFocused();
            await expect(emoji).toBeVisible();
            await expect(editor).toContainText(WRAPPING_TEXT);
            await editor.fill("");
            await editor.blur();
            await expect(emoji).toBeHidden();
            await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
            await expect
              .poll(() => composer.evaluate((element) => element.getBoundingClientRect().bottom))
              .toBeGreaterThan(VIEWPORT.height - KEYBOARD_INSET);
          }

          await editor.tap();
          await openKeyboard(page);
          const resolve = composer.getByTestId("replyAndResolveToggle");
          await expect(editor).toBeFocused();
          await resolve.tap();
          await expect(resolve).toHaveAttribute("aria-pressed", "true");
          await expect(editor).toBeFocused();
          await resolve.tap();
          await expect(resolve).toHaveAttribute("aria-pressed", "false");
          await expect(editor).toBeFocused();
          await emoji.tap();
          const emojiDrawer = page.getByRole("dialog", {
            name: "Insert emoji or GIF",
            exact: true,
          });
          const emojiSearch = emojiDrawer.getByPlaceholder("Search for an emoji...");
          await expect(emojiDrawer).toBeVisible();
          await expect(emojiSearch).not.toBeFocused();
          await expect(emojiDrawer.getByRole("tab", { name: "Emoji", exact: true })).toBeFocused();
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-emoji-drawer.png") });
          await page.keyboard.press("Escape");
          await expect(emojiDrawer).toBeHidden();
          await expect(editor).toBeFocused();
          await emoji.tap();
          await emojiSearch.fill("party popper");
          await openKeyboard(page);
          await expect(emojiSearch).toBeFocused();
          const partyEmoji = emojiDrawer.getByRole("button", { name: "🎉", exact: true });
          await expect(partyEmoji).toBeVisible();
          await expect
            .poll(() => partyEmoji.evaluate((element) => element.getBoundingClientRect().bottom))
            .toBeLessThanOrEqual(VIEWPORT.height - KEYBOARD_INSET);
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-emoji-search.png") });
          await partyEmoji.tap();
          await expect(emojiDrawer).toBeHidden();
          await expect(editor).toBeFocused();
          await expect(editor).toContainText("🎉");
          await emoji.tap();
          await expect(emojiDrawer).toBeVisible();
          await expect(emojiDrawer.getByRole("tab", { name: "Emoji", exact: true })).toBeFocused();
          await page.keyboard.press("Escape");
          await expect(emojiDrawer).toBeHidden();
          await expect(editor).toBeFocused();
          await editor.fill("Keep this draft open");
          await editor.blur();
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          await expect(emoji).toBeVisible();
          expect(await editorNode?.evaluate((element) => element.isConnected)).toBe(true);
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-draft-blurred.png") });
          await resolve.tap();
          await expect(editor).not.toBeFocused();
          await resolve.tap();

          await editor.fill(Array.from({ length: 16 }, () => WRAPPING_TEXT).join("\n"));
          await openKeyboard(page);
          const scrollbar = composer.locator("[data-scroll-area-scrollbar]");
          const viewport = composer.locator("[data-scroll-area-viewport]");
          await expect(scrollbar).toBeVisible();
          await expect
            .poll(() => viewport.evaluate((element) => element.scrollHeight > element.clientHeight))
            .toBe(true);
          await editor.blur();
          await page.mouse.move(0, 0);
          await expect(scrollbar).toBeVisible();
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-overflow.png") });
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          const draftHeight = await viewport.evaluate((element) => element.clientHeight);
          const fade = composer.locator(".composer-bottom-fade");
          await editor.focus();
          for (const step of [
            { inset: 300, paneTop: 0, offsetTop: 0 },
            { inset: 420, paneTop: 0, offsetTop: 0 },
            { inset: 360, paneTop: -420, offsetTop: 0 },
            { inset: 420, paneTop: -500, offsetTop: 80 },
            { inset: 300, paneTop: -400, offsetTop: 0 },
            { inset: 300, paneTop: 0, offsetTop: 0 },
          ]) {
            await page.locator("#main-content").evaluate((element, next) => {
              element.style.top = `${next.paneTop}px`;
              const keyboard = window as unknown as KeyboardWindow;
              keyboard.__setVisualViewportOffsetTop(next.offsetTop);
              keyboard.__setKeyboardInset(next.inset);
            }, step);
            await expect
              .poll(() =>
                composer.evaluate((element) => {
                  const visibleViewport = window.visualViewport;
                  return Math.abs(
                    element.getBoundingClientRect().bottom -
                      ((visibleViewport?.offsetTop ?? 0) + (visibleViewport?.height ?? 0)),
                  );
                }),
              )
              .toBeLessThanOrEqual(1);
            await expect
              .poll(() =>
                fade.evaluate(
                  (element) =>
                    element.getBoundingClientRect().bottom -
                    document.body.getBoundingClientRect().bottom,
                ),
              )
              .toBeGreaterThanOrEqual(-1);
            await expect
              .poll(() => viewport.evaluate((element) => element.clientHeight))
              .toBe(draftHeight);
          }
          await editor.blur();
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          await expect
            .poll(() => viewport.evaluate((element) => element.clientHeight))
            .toBe(draftHeight);
          await editor.fill("");
          await editor.blur();
          await expect(scrollbar).toBeHidden();
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });

  test("reply controls preserve a closed keyboard and dismiss it after sending", async ({
    browser,
    workspaceActors,
  }, testInfo) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Mobile reply focus ${shortId()}`,
    });
    const { rootReply } = await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      rootContent: `Mobile reply target ${shortId()}`,
    });

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await post.navigateTo({ page });
          const composer = page.getByTestId("post-floating-composer");
          const editor = composer.getByRole("textbox");
          const replyButton = page.locator(`#reply-${rootReply.id}`).getByRole("button", {
            name: "Reply",
            exact: true,
          });
          const clearTarget = composer.getByRole("button", {
            name: "Reply to post instead",
            exact: true,
          });
          await replyButton.tap();
          await expect(editor).toBeFocused();
          await editor.fill("Keep this draft while changing targets");
          await openKeyboard(page);
          await clearTarget.tap();
          await expect(editor).toBeFocused();
          await expect(editor).toHaveText("Keep this draft while changing targets");

          await replyButton.tap();
          await expect(clearTarget).toBeVisible();
          await page
            .locator(`#reply-${rootReply.id}`)
            .getByText(/^Mobile reply target/)
            .tap();
          await expect(page.locator("[data-context-menu-trigger]:focus")).toHaveCount(0);
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          await expect(editor).not.toBeFocused();
          await page.screenshot({ path: testInfo.outputPath("mobile-thread-keyboard-closed.png") });
          await clearTarget.tap();
          await expect(editor).not.toBeFocused();
          await expect(clearTarget).toBeHidden();
          const moreOptions = page
            .locator(`#reply-${rootReply.id}`)
            .getByTestId("replyMoreOptions");
          await moreOptions.tap();
          const replyActions = page.getByRole("dialog", { name: "Reply actions", exact: true });
          await expect(replyActions).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(replyActions).toBeHidden();
          await expect(moreOptions).toBeFocused();

          const content = `Mobile reply sent ${shortId()}`;
          await editor.fill(content);
          await openKeyboard(page);
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-keyboard-open.png") });
          await composer.getByTestId("sendReplyButton").tap();
          await expect(editor).not.toBeFocused();
          await expect(editor).toBeEmpty();
          await page.evaluate(() => (window as unknown as KeyboardWindow).__setKeyboardInset(0));
          await expect(
            page.locator('[id^="reply-"]').filter({ hasText: content }).first(),
          ).toBeVisible();
          await awaitServerMutations(page);
          await page.screenshot({ path: testInfo.outputPath("mobile-reply-sent.png") });
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });

  test("restored post content and header stay inside the mobile keyboard viewport", async ({
    browser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const titleText = `Restored mobile keyboard draft ${shortId()}`;

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await circle.navigateTo({ page });
          await page.getByTestId("circleComposerButtonMobile").click();

          const dialog = page.getByRole("dialog");
          const closeButton = page.getByRole("button", { name: "Close composer" });
          const title = page.getByTestId("titleEditor").getByRole("textbox");
          const content = page.getByTestId("contentEditor").getByRole("textbox");

          await expect(title).not.toBeFocused();
          await expect(content).not.toBeFocused();
          await closeButton.focus();
          await page.keyboard.press("Escape");
          await expect(dialog).toBeVisible();

          await title.fill(titleText);
          await content.fill(Array.from({ length: 24 }, () => WRAPPING_TEXT).join("\n"));
          await expect
            .poll(() =>
              page.evaluate(
                (expectedTitle) =>
                  Object.entries(localStorage).some(
                    ([key, value]) => key.startsWith("drafts::") && value.includes(expectedTitle),
                  ),
                titleText,
              ),
            )
            .toBe(true);

          await page.reload({ waitUntil: "load" });
          await page.getByTestId("circleComposerButtonMobile").click();
          await expect(title).toContainText(titleText);
          await expect(content).toContainText(WRAPPING_TEXT);
          await expect(title).not.toBeFocused();
          await expect(content).not.toBeFocused();

          await content.tap();
          await expect(content).toBeFocused();
          await openKeyboard(page);

          const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
          await expect
            .poll(() => page.locator("body").evaluate((element) => element.clientHeight))
            .toBe(keyboardTop);
          await expect.poll(() => caretBottom(content)).toBeLessThanOrEqual(keyboardTop - 14);
          expect(await page.evaluate(() => window.scrollY)).toBe(0);

          const scroller = page.getByTestId("mobilePostComposerScroller");
          const header = page.getByTestId("mobilePostComposerHeader");
          const headerBeforePan = await header.boundingBox();
          expect(headerBeforePan).not.toBeNull();
          await panVisualViewport(page, 220);
          await expect
            .poll(async () => {
              const box = await header.boundingBox();
              return box && headerBeforePan ? box.y - headerBeforePan.y : Number.POSITIVE_INFINITY;
            })
            .toBeCloseTo(220, 0);
          const headerBefore = await header.boundingBox();
          expect(headerBefore).not.toBeNull();

          await scroller.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
          await expect.poll(() => scroller.evaluate((element) => element.scrollTop > 0)).toBe(true);
          await expect
            .poll(async () => {
              const box = await header.boundingBox();
              return box && headerBefore
                ? Math.abs(box.y - headerBefore.y)
                : Number.POSITIVE_INFINITY;
            })
            .toBeLessThanOrEqual(1);
          expect(
            await header.evaluate((element) => {
              const bounds = element.getBoundingClientRect();
              const foreground = document.elementFromPoint(
                bounds.left + bounds.width / 2,
                bounds.top + 8,
              );
              return foreground !== null && element.contains(foreground);
            }),
          ).toBe(true);

          await scroller.evaluate((element) => element.scrollTo({ top: 0 }));
          await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBe(0);
          const headerAfter = await header.boundingBox();
          expect(headerAfter).not.toBeNull();
          if (headerBefore && headerAfter) expect(headerAfter.y).toBeCloseTo(headerBefore.y, 0);
          await expect(title).toBeVisible();

          await title.tap();
          await expect(title).toBeFocused();
          await title.press("Meta+Enter");
          await expect(dialog).not.toBeVisible({ timeout: 15_000 });
          await expect(page.getByTestId("postTitle").getByText(titleText)).toBeVisible();
          await awaitServerMutations(page);
        },
      });
    } finally {
      await circle.deleteCircle();
    }
  });

  test("desktop DM composer keeps rounded corners and an unobstructed scrollbar", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
    const composer = dmComposer(page);
    const content = `${WRAPPING_TEXT.repeat(40)} ${shortId()}`;
    await composer.getByRole("textbox").fill(content);
    await page.getByTestId("sendMessageButton").click();
    await expect(page.getByText(content, { exact: true })).toBeVisible({ timeout: 15_000 });

    await expect(composer).toHaveCSS("border-top-left-radius", "24px");
    await expect(composer).toHaveCSS("border-bottom-left-radius", "24px");
    const viewport = page.getByTestId("dm-message-scroll");
    await expect(viewport).toHaveCSS("overflow-y", "auto");
    await expect
      .poll(() => viewport.evaluate((element) => element.scrollHeight > element.clientHeight))
      .toBe(true);
    await expect
      .poll(async () => {
        const composerBox = await composer.boundingBox();
        const viewportBox = await viewport.boundingBox();
        return composerBox && viewportBox
          ? viewportBox.y + viewportBox.height - composerBox.y
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(0);
  });

  for (const [surface, width] of [
    ["agent", 390],
    ["DM", 390],
    ["agent", 820],
  ] as const) {
    test(`${surface} composer follows the visible keyboard edge at ${width}px while the viewport pans`, async ({
      browser,
      browserName,
      workspaceActors,
    }) => {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await page.setViewportSize({ width, height: VIEWPORT.height });
          if (surface === "agent") {
            await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
            await page.goto("/agents");
          } else
            await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
              page,
            });

          const composer =
            surface === "agent"
              ? page.getByRole("region", { name: "Message composer", exact: true })
              : dmComposer(page);
          const editor = composer.getByRole("textbox");
          await expect(editor).toBeVisible({ timeout: 30_000 });
          await editor.tap();
          await openKeyboard(page);

          if (browserName === "chromium") await swipeEmptyComposer(page, editor);

          await panEmptyAndPopulatedComposer({
            page,
            composer,
            editor,
            expectedBottom: VIEWPORT.height - KEYBOARD_INSET - (surface === "DM" ? 8 : 0),
          });

          await editor.pressSequentially(" still editable");
          await expect(editor).toHaveText("A stable draft still editable");
          await expect(editor).toBeFocused();
          await expect(page.locator("#main-content")).toHaveJSProperty("scrollTop", 0);
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
          await page.screenshot({ path: test.info().outputPath("keyboard-open.png") });
        },
      });
    });
  }

  for (const atEnd of [true, false]) {
    test(`DM first keyboard focus ${atEnd ? "keeps the latest message visible" : "preserves an older reading position"}`, async ({
      browser,
      workspaceActors,
    }) => {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
          await sendMessage({ page, content: `${WRAPPING_TEXT.repeat(40)} ${shortId()}` });
          await awaitServerMutations(page);

          const editor = dmComposer(page).getByRole("textbox");
          const viewport = page.getByTestId("dm-message-scroll");
          await editor.blur();
          await expect
            .poll(() => viewport.evaluate((element) => element.scrollHeight - element.clientHeight))
            .toBeGreaterThan(500);
          await viewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
          await expect
            .poll(() =>
              viewport.evaluate(
                (element) => element.scrollHeight - element.clientHeight - element.scrollTop,
              ),
            )
            .toBeLessThanOrEqual(4);

          const readingOffset = await viewport.evaluate((element, end) => {
            element.dispatchEvent(new Event("touchstart", { bubbles: true }));
            if (!end) element.scrollTop -= 200;
            element.dispatchEvent(new Event("scroll"));
            return element.scrollTop;
          }, atEnd);
          await editor.tap();
          await openKeyboard(page);
          await expect(editor).toBeFocused();
          await expect
            .poll(() =>
              dmComposer(page).evaluate((element) => element.getBoundingClientRect().bottom),
            )
            .toBeLessThanOrEqual(VIEWPORT.height - KEYBOARD_INSET);

          if (atEnd) {
            await expect
              .poll(() =>
                viewport.evaluate(
                  (element) => element.scrollHeight - element.clientHeight - element.scrollTop,
                ),
              )
              .toBeLessThanOrEqual(4);
          } else {
            await expect
              .poll(() => viewport.evaluate((element) => element.scrollTop))
              .toBeCloseTo(readingOffset, 0);
          }

          await page.screenshot({ path: test.info().outputPath("dm-first-keyboard-focus.png") });
        },
      });
    });
  }

  test("DM field lifts above the keyboard and stays still on the second line", async ({
    browser,
    workspaceActors,
  }) => {
    await withMobileKeyboardContext({
      browser,
      workspaceActors,
      run: async (page) => {
        await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
        await sendMessage({ page, content: `${WRAPPING_TEXT.repeat(20)} ${shortId()}` });

        const composer = dmComposer(page);
        const sendButton = page.getByTestId("sendMessageButton");
        await expect(composer).toBeVisible();
        await expect
          .poll(async () => {
            const messagesBox = await page.getByTestId("dm-message-scroll").boundingBox();
            const composerBox = await composer.boundingBox();
            return messagesBox && composerBox
              ? messagesBox.y + messagesBox.height - composerBox.y
              : Number.POSITIVE_INFINITY;
          })
          .toBeLessThanOrEqual(0);
        const restingSendBox = await sendButton.boundingBox();
        await expect
          .poll(async () => {
            const box = await composer.boundingBox();
            return box ? VIEWPORT.height - box.y - box.height : 0;
          })
          .toBeGreaterThanOrEqual(12);

        const editor = page.getByRole("textbox");
        await editor.fill(Array.from({ length: 12 }, () => WRAPPING_TEXT).join("\n"));
        await editor.evaluate((element) => element.blur());
        const scrollViewport = composer.locator("[data-scroll-area-viewport]");
        const scrollbar = composer.locator("[data-scroll-area-scrollbar]");
        await expect(scrollbar).toBeVisible();
        await expect
          .poll(() =>
            scrollViewport.evaluate((element) => element.scrollHeight > element.clientHeight),
          )
          .toBe(true);
        const restingEditorHeight = await scrollViewport.evaluate(
          (element) => element.clientHeight,
        );
        await editor.click();
        await openKeyboard(page);
        await expect(scrollViewport).toHaveJSProperty("clientHeight", restingEditorHeight);
        await expect(scrollbar).toBeVisible();

        const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
        await expect
          .poll(async () => {
            const box = await composer.boundingBox();
            return box ? box.y + box.height : Number.POSITIVE_INFINITY;
          })
          .toBeLessThanOrEqual(keyboardTop - 8);
        await expect
          .poll(async () => {
            const box = await composer.boundingBox();
            return box ? box.y + box.height : 0;
          })
          .toBeGreaterThanOrEqual(keyboardTop - 10);
        await expect(page.locator("#main-content")).toHaveJSProperty("scrollTop", 0);
        const raisedSendBox = await sendButton.boundingBox();
        expect(raisedSendBox?.width).toBe(restingSendBox?.width);
        expect(raisedSendBox?.height).toBe(restingSendBox?.height);

        await editor.pressSequentially(WRAPPING_TEXT);
        const editorBox = await editor.boundingBox();
        expect(editorBox).not.toBeNull();
        if (editorBox) expect(editorBox.height).toBeGreaterThan(30);

        const bottoms = await typeCollectingElementBottoms({
          editor,
          element: scrollViewport,
          characters: "steady as we type",
        });
        expectSteady(bottoms);

        const scrollY = await page.evaluate(() => window.scrollY);
        expect(scrollY).toBe(0);

        await page.evaluate((height) => {
          Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
          (window as unknown as KeyboardWindow).__setKeyboardInset(0);
        }, keyboardTop);
        await expect(page.locator("body")).toHaveCSS("height", `${keyboardTop}px`);

        await page.evaluate((height) => {
          Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
        }, VIEWPORT.height);
        await page.setViewportSize({ width: VIEWPORT.width, height: keyboardTop });
        await openKeyboard(page);
        await expect
          .poll(async () => {
            const box = await composer.boundingBox();
            return box ? box.y + box.height : 0;
          })
          .toBeGreaterThanOrEqual(keyboardTop - 10);
        await expect(composer).toBeInViewport({ ratio: 1 });
        await expect(scrollViewport).toHaveJSProperty("clientHeight", restingEditorHeight);
        await expect(scrollbar).toBeVisible();
      },
    });
  });

  test("reply composer stays anchored above the keyboard while text wraps", async ({
    browser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      content: Array.from({ length: 6 }, () => WRAPPING_TEXT).join(" "),
      title: `Keyboard stability ${shortId()}`,
    });

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          test.skip(
            !(await page.evaluate(() => "navigation" in window)),
            "The virtualized reply page requires the Navigation API",
          );

          await post.navigateTo({ page });

          const composer = page.getByTestId("post-floating-composer");
          const editor = composer.getByRole("textbox");
          await editor.click();
          await openKeyboard(page);

          await editor.pressSequentially(WRAPPING_TEXT);

          const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
          const attachButton = composer.getByRole("button", { name: "Attach file" });
          const sendButton = composer.getByTestId("sendReplyButton");
          await expect
            .poll(async () => {
              const boxes = await Promise.all([
                attachButton.boundingBox(),
                sendButton.boundingBox(),
              ]);
              if (boxes.some((box) => box === null)) return Number.POSITIVE_INFINITY;

              return Math.max(...boxes.map((box) => (box ? box.y + box.height : 0)));
            })
            .toBeLessThanOrEqual(keyboardTop);

          const bottoms = await typeCollectingElementBottoms({
            editor,
            element: composer,
            characters: "steady as we type",
          });
          expectSteady(bottoms);
          await expect.poll(() => caretBottom(editor)).toBeLessThanOrEqual(keyboardTop);

          const finalBoxes = await Promise.all([
            attachButton.boundingBox(),
            sendButton.boundingBox(),
          ]);
          expect(finalBoxes.every((box) => box !== null)).toBe(true);
          expect(
            Math.max(...finalBoxes.map((box) => (box ? box.y + box.height : 0))),
          ).toBeLessThanOrEqual(keyboardTop);

          expect(await page.evaluate(() => window.scrollY)).toBe(0);
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });

  test("pinned thread reply stays above the keyboard without fighting caret scroll", async ({
    browser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      content: Array.from({ length: 6 }, () => WRAPPING_TEXT).join(" "),
      title: `Pinned keyboard stability ${shortId()}`,
    });
    const { rootReply } = await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      rootContent: `Pinned keyboard root ${shortId()}`,
    });

    try {
      await withMobileKeyboardContext({
        browser,
        workspaceActors,
        run: async (page) => {
          test.skip(
            !(await page.evaluate(() => "navigation" in window)),
            "The virtualized reply page requires the Navigation API",
          );

          await post.navigateTo({ page });
          const reply = page.getByText(rootReply.content, { exact: true });
          await expect(reply).toBeVisible();
          const replyButton = page
            .locator(`#reply-${rootReply.id}`)
            .getByRole("button", { name: "Reply", exact: true })
            .filter({ visible: true });
          await expect(replyButton).toBeVisible();
          await replyButton.dispatchEvent("click");

          const composer = page.getByTestId("post-floating-composer");
          const editor = composer.getByRole("textbox");
          await expect(editor).toBeFocused();
          await openKeyboard(page);
          await editor.pressSequentially(WRAPPING_TEXT);

          const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
          const attachButton = composer.getByRole("button", { name: "Attach file" });
          const sendButton = composer.getByTestId("sendReplyButton");
          await expect
            .poll(async () => {
              const boxes = await Promise.all([
                attachButton.boundingBox(),
                sendButton.boundingBox(),
              ]);
              if (boxes.some((box) => box === null)) return Number.POSITIVE_INFINITY;

              return Math.max(...boxes.map((box) => (box ? box.y + box.height : 0)));
            })
            .toBeLessThanOrEqual(keyboardTop);

          const pinnedTop = await composer.evaluate(
            (element) => element.getBoundingClientRect().top,
          );
          const bottoms = await typeCollectingElementBottoms({
            editor,
            element: composer,
            characters: "steady as we type",
          });
          expectSteady(bottoms);
          await expect
            .poll(() => composer.evaluate((element) => element.getBoundingClientRect().top))
            .toBeLessThanOrEqual(pinnedTop + 1);
          expect(await page.evaluate(() => window.scrollY)).toBe(0);

          await page.locator("#main-content").evaluate((element) => {
            element.scrollTo({ top: 0, behavior: "instant" });
          });
          await expect(composer).toBeInViewport();
          await expect(editor).toBeFocused();
          await expect(
            page.getByRole("navigation", { name: "Post navigation" }),
          ).not.toHaveAttribute("inert", "");
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });
});

test("keeps a long composer title caret inside the keyboard viewport", async ({
  browser,
  workspaceActors,
}) => {
  const circle = await createCircle({
    kind: "posts",
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });
  try {
    await withMobileKeyboardContext({
      browser,
      workspaceActors,
      run: async (page) => {
        await circle.navigateTo({ page });
        await page.getByTestId("circleComposerButtonMobile").click();
        const title = page.getByTestId("titleEditor").getByRole("textbox");
        await title.click();
        await title.fill(
          Array.from(
            { length: 24 },
            () => "A long conversation title that wraps onto several lines",
          ).join(" "),
        );
        await openKeyboard(page);
        await title.press("End");
        await expect
          .poll(() => caretBottom(title))
          .toBeLessThanOrEqual(VIEWPORT.height - KEYBOARD_INSET);
        const close = await page.getByRole("button", { name: "Close composer" }).boundingBox();
        expect(close).not.toBeNull();
        expect(close?.y).toBeGreaterThanOrEqual(0);
      },
    });
  } finally {
    await circle.deleteCircle();
  }
});
