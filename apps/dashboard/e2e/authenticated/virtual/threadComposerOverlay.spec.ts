import type { Page } from "@playwright/test";
import { doubleClickFirstEditorWord, expectFloatingMenuInView } from "$e2e/fixtures";
import { makePostThroughUI } from "$e2e/fixtures/posts";
import {
  expect,
  expectNoBoundary,
  newVirtualContext,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

const descendToBottom = async (page: Page) => {
  let stableBottoms = 0;
  for (const _ of Array.from({ length: 60 }).keys()) {
    const atBottom = await page.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) return false;
      const gap = main.scrollHeight - main.scrollTop - main.clientHeight;
      if (gap <= 4) return true;
      main.scrollTop = main.scrollHeight;
      return false;
    });
    stableBottoms = atBottom ? stableBottoms + 1 : 0;
    if (stableBottoms >= 2) return;
    await page.waitForTimeout(300);
  }
  throw new Error("never reached a stable thread bottom");
};

const sendTopLevelReply = async (poster: Page, text: string) => {
  const editor = poster.locator(".ProseMirror[contenteditable=true]").last();
  await editor.click();
  await editor.pressSequentially(text, { delay: 5 });
  await poster.getByTestId("sendReplyButton").last().click();
  await poster.waitForTimeout(600);
};

const seedFillerReplies = async (page: Page, marker: number, count: number) => {
  for (const index of Array.from({ length: count }).keys()) {
    await sendTopLevelReply(page, `filler ${index} ${marker}`);
  }
};

const mainScrollSlack = (page: Page) =>
  page.evaluate(() => {
    const main = document.getElementById("main-content");
    return main ? main.scrollHeight - main.clientHeight : 0;
  });

const openComposerOn = async (page: Page, replyText: string) => {
  const reply = page.getByText(replyText, { exact: true });
  await expect(reply).toBeVisible({ timeout: 20_000 });
  await page.mouse.move(0, 0);
  const subreplyRow = reply.locator("xpath=ancestor::*[contains(@id, '-subreply-')][1]");

  if ((await subreplyRow.count()) === 0) {
    const parentRow = reply.locator("xpath=ancestor::*[starts-with(@id, 'reply-')][1]");
    await reply.hover();
    await parentRow.getByRole("button", { name: "Reply", exact: true }).click({ timeout: 10_000 });
  } else {
    await reply.hover();
    const replyButton = subreplyRow.getByRole("button", { name: "Reply to Thread", exact: true });
    await expect(replyButton).toBeVisible();
    await replyButton.click();
  }

  const composer = page.getByTestId("post-floating-composer");
  const editor = composer.locator(".ProseMirror[contenteditable=true]");
  await expect(editor).toBeVisible({ timeout: 10_000 });
  await expect(editor).toBeFocused({ timeout: 10_000 });
  return { composer, editor };
};

const openThreadComposer = async (page: Page, rootText: string) => {
  await descendToBottom(page);
  return openComposerOn(page, rootText);
};

const floatingComposerGeometry = (page: Page) =>
  page.evaluate(() => {
    const composer = document.querySelector('[data-testid="post-floating-composer"]');
    if (!(composer instanceof HTMLElement)) throw new Error("floating composer missing");
    const rect = composer.getBoundingClientRect();
    return {
      top: rect.top,
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  });

const activeElementInComposer = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement &&
      active.closest('[data-testid="post-floating-composer"]') !== null
    );
  });

const composerViewportTop = (page: Page) =>
  page.evaluate(() => {
    const composer = document.querySelector('[data-testid="post-floating-composer"]');
    if (!(composer instanceof HTMLElement)) throw new Error("no floating composer");
    return composer.getBoundingClientRect().top;
  });

const expectNavigationTarget = async (page: Page) => {
  const target = page.locator("[data-navigation-target]");
  await expect(target).toHaveCount(1, { timeout: 30_000 });
  await expect(target).toBeVisible();
  return target;
};

test.describe("floating thread composer continuity", () => {
  test("caret survives a concurrent same-thread reply and the composer stays fixed", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `floating caret root ${marker}`;
    const arrivalText = `floating caret arrival ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Floating caret continuity",
      postContent: "Composer continuity fixture post.",
    });

    try {
      await seedFillerReplies(poster, marker, 10);
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { editor } = await openThreadComposer(virtualPage, rootText);
      expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
      await editor.pressSequentially("hello world", { delay: 10 });
      for (const _ of Array.from({ length: 6 }).keys()) {
        await virtualPage.keyboard.press("ArrowLeft");
      }
      const pinnedTop = await composerViewportTop(virtualPage);

      const { composer: posterComposer, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterComposer.getByTestId("sendReplyButton").click();

      await expect(virtualPage.getByText(arrivalText, { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      expect(await activeElementInComposer(virtualPage)).toBe(true);
      await virtualPage.keyboard.type("X", { delay: 30 });
      await expect(editor).toHaveText("helloX world");

      const geometry = await floatingComposerGeometry(virtualPage);
      expect(geometry.left).toBeGreaterThanOrEqual(0);
      expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight);

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });

  test("an open mention popup survives a concurrent same-thread reply", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `floating mention root ${marker}`;
    const arrivalText = `floating mention arrival ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Floating mention continuity",
      postContent: "Composer continuity fixture post.",
    });

    try {
      await seedFillerReplies(poster, marker, 10);
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { editor } = await openThreadComposer(virtualPage, rootText);
      expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
      await editor.pressSequentially("ping @Aus", { delay: 20 });
      const suggestionList = virtualPage.getByTestId("mention-suggestion-list");
      await expect(suggestionList).toBeVisible({ timeout: 10_000 });
      await expectFloatingMenuInView(virtualPage.getByLabel("Mention suggestions"));
      const pinnedTop = await composerViewportTop(virtualPage);

      const { composer: posterComposer, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterComposer.getByTestId("sendReplyButton").click();

      await expect(virtualPage.getByText(arrivalText, { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      await expect(suggestionList).toBeVisible();
      expect(await activeElementInComposer(virtualPage)).toBe(true);

      await virtualPage.keyboard.press("Escape");
      await expect(suggestionList).not.toBeVisible();

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });

  test("the subreply formatting toolbar stays in view without releasing its composer", async ({
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `floating formatting root ${marker}`;
    const subreplyText = `floating formatting subreply ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Floating formatting menu",
      postContent: "Formatting menu fixture post.",
    });
    await sendTopLevelReply(virtualPage, rootText);

    await virtualPage.goto(postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);

    const { editor: firstEditor, composer: firstComposer } = await openThreadComposer(
      virtualPage,
      rootText,
    );
    await firstEditor.pressSequentially(subreplyText, { delay: 5 });
    await firstComposer.getByTestId("sendReplyButton").click();
    await expect(virtualPage.getByText(subreplyText, { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    const { editor } = await openComposerOn(virtualPage, subreplyText);
    await editor.pressSequentially("format this reply", { delay: 5 });
    const pinnedTop = await composerViewportTop(virtualPage);
    await doubleClickFirstEditorWord(editor);

    const toolbar = virtualPage.getByRole("toolbar", { name: "Text formatting" });
    await expectFloatingMenuInView(toolbar);
    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.keyboard.press("Tab");
    await expect(toolbar.getByRole("button", { name: "Text style" })).toBeFocused();
    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.keyboard.press("Escape");
    await expect(toolbar).not.toBeVisible();
    await expect(editor).toBeFocused();
    await expect(virtualPage.getByTestId("post-floating-composer")).toBeVisible();
    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await doubleClickFirstEditorWord(editor);
    await expectFloatingMenuInView(toolbar);
    await toolbar.getByRole("button", { name: "Bold" }).click();
    await expect(editor).toBeFocused();
    await expect(virtualPage.getByTestId("post-floating-composer")).toBeVisible();
    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.getByTestId("postTitle").click();
    await expect(toolbar).not.toBeVisible();
  });

  test("sending your own reply keeps the composer pinned in place", async ({ virtualPage }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `floating pin root ${marker}`;
    const sentText = `floating pin sent ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Floating own-send pinning",
      postContent: "Composer pinning fixture post.",
    });
    await seedFillerReplies(virtualPage, marker, 10);
    await sendTopLevelReply(virtualPage, rootText);

    await virtualPage.goto(postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);

    const { composer, editor } = await openThreadComposer(virtualPage, rootText);
    expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
    await editor.pressSequentially(sentText, { delay: 5 });
    const pinnedTop = await composerViewportTop(virtualPage);

    await composer.getByTestId("sendReplyButton").click();

    const sentRow = virtualPage.locator("[data-vrow-index]").getByText(sentText, { exact: true });
    await expect(sentRow).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(async () => {
        const sentBottom = await sentRow.evaluate(
          (element) => element.getBoundingClientRect().bottom,
        );
        return sentBottom - (await composerViewportTop(virtualPage));
      })
      .toBeLessThanOrEqual(2);

    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
    expect(await activeElementInComposer(virtualPage)).toBe(true);

    await expectNoBoundary(virtualPage);
  });

  test("a keyboard send keeps a composer above later threads pinned", async ({ virtualPage }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `floating splice root ${marker}`;
    const sentText = `floating splice sent ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Floating splice pinning",
      postContent: "Composer splice fixture post.",
    });
    await sendTopLevelReply(virtualPage, rootText);
    await seedFillerReplies(virtualPage, marker, 14);

    await virtualPage.goto(postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);
    await virtualPage.evaluate(() => {
      const main = document.getElementById("main-content");
      if (main) main.scrollTop = 0;
    });
    await virtualPage.waitForTimeout(900);

    const { editor } = await openComposerOn(virtualPage, rootText);
    await editor.pressSequentially(sentText, { delay: 5 });
    const pinnedTop = await composerViewportTop(virtualPage);

    await virtualPage.keyboard.press("ControlOrMeta+Enter");

    const sentRow = virtualPage.locator("[data-vrow-index]").getByText(sentText, { exact: true });
    await expect(sentRow).toBeVisible({ timeout: 30_000 });
    await virtualPage.waitForTimeout(600);

    expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
    expect(await activeElementInComposer(virtualPage)).toBe(true);

    await expectNoBoundary(virtualPage);
  });

  test("a selected thread can jump back into view before navigating between threads", async ({
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `floating target jump root ${marker}`;
    const post = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Floating target navigation",
      postContent: "Target navigation fixture post.",
    });

    await seedFillerReplies(virtualPage, marker, 5);
    await sendTopLevelReply(virtualPage, rootText);
    await seedFillerReplies(virtualPage, marker + 1, 5);

    await virtualPage.goto(post.postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);

    const { composer } = await openThreadComposer(virtualPage, rootText);
    const targetButton = composer
      .getByRole("button", {
        name: /^Replying to .+’s thread$/u,
      })
      .filter({ visible: true });
    await expect(targetButton).toBeVisible();

    const scroller = virtualPage.locator("#main-content");
    await scroller.hover({ position: { x: 8, y: 80 } });
    await virtualPage.mouse.wheel(0, -(await scroller.evaluate((element) => element.scrollHeight)));
    await expect
      .poll(() => virtualPage.locator("#main-content").evaluate((element) => element.scrollTop))
      .toBe(0);

    await targetButton.click();
    const target = virtualPage.getByText(rootText, { exact: true });
    await expect(target).toBeInViewport();
    await expect
      .poll(async () => {
        const bounds = await target.boundingBox();
        return (
          bounds !== null && bounds.y + bounds.height <= (await composerViewportTop(virtualPage))
        );
      })
      .toBe(true);

    const navigation = composer.getByRole("navigation", { name: "Post navigation" });
    const previous = navigation.getByRole("button", { name: "Previous thread" });
    const next = navigation.getByRole("button", { name: "Next thread" });
    await expect(previous).toBeEnabled();
    await expect(next).toBeEnabled();

    await previous.click();
    const previousTarget = await expectNavigationTarget(virtualPage);
    await expect(previousTarget).toContainText(`filler 4 ${marker}`);
    await expect(next).toBeEnabled();

    await next.click();
    const nextTarget = await expectNavigationTarget(virtualPage);
    await expect(nextTarget).toContainText(rootText);
    await expect(composer).toBeVisible();
    await expectNoBoundary(virtualPage);
  });

  test("an open emoji picker survives a concurrent same-thread reply", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `floating emoji root ${marker}`;
    const arrivalText = `floating emoji arrival ${marker}`;

    const posterContext = await newVirtualContext(browser, {
      storageState: "e2e/.auth/user.json",
    });
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "all-hands",
      postTitle: "Floating emoji continuity",
      postContent: "Composer continuity fixture post.",
    });

    try {
      await seedFillerReplies(poster, marker, 10);
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { composer, editor } = await openThreadComposer(virtualPage, rootText);
      expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
      await editor.pressSequentially("emoji hold", { delay: 10 });
      await composer.getByRole("button", { name: "Insert emoji" }).click();
      const search = virtualPage.getByPlaceholder("Search for an emoji...");
      await expect(search).toBeVisible({ timeout: 10_000 });
      await virtualPage.waitForTimeout(6000);
      const pinnedTop = await composerViewportTop(virtualPage);

      const { composer: posterComposer, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterComposer.getByTestId("sendReplyButton").click();

      const arrivalRow = virtualPage
        .locator("[data-vrow-index]")
        .getByText(arrivalText, { exact: true });
      await expect(arrivalRow).toBeVisible({ timeout: 30_000 });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await composerViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      await expect(search).toBeVisible();

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });

  test("a deleted thread root falls back to the post composer and preserves the draft", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `floating deletion root ${marker}`;
    const draftText = `floating deletion draft ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Floating deletion recovery",
      postContent: "Composer deletion fixture post.",
    });

    try {
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { composer, editor } = await openThreadComposer(virtualPage, rootText);
      await editor.pressSequentially(draftText, { delay: 10 });

      const posterRoot = poster.getByText(rootText, { exact: true });
      await expect(posterRoot).toBeVisible({ timeout: 20_000 });
      await posterRoot.hover();
      await poster.waitForTimeout(600);
      await posterRoot.click({ button: "right" });
      await poster.getByRole("menuitem", { name: "Delete reply", exact: true }).click();
      await poster.getByRole("button", { name: "Delete my reply" }).click();

      await expect(composer).toBeVisible({ timeout: 30_000 });
      await expect(
        virtualPage.getByText(
          "This thread is no longer available. Your draft is now replying to the post.",
        ),
      ).toBeVisible({
        timeout: 10_000,
      });
      await expect(
        composer.getByRole("button", { name: /^Replying to .+’s thread$/u }),
      ).toHaveCount(0);
      await expect(
        composer.getByRole("button", { name: "Reply to post instead", exact: true }),
      ).toHaveCount(0);
      await expect(editor).toContainText(draftText);

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });
});
