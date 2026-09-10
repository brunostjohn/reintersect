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

  const overlay = page.getByTestId("threadComposerOverlay");
  const editor = overlay.locator(".ProseMirror[contenteditable=true]");
  await expect(editor).toBeVisible({ timeout: 10_000 });
  await expect(editor).toBeFocused({ timeout: 10_000 });
  return { overlay, editor };
};

const openThreadComposer = async (page: Page, rootText: string) => {
  await descendToBottom(page);
  return openComposerOn(page, rootText);
};

const overlaySlotAlignment = (page: Page) =>
  page.evaluate(() => {
    const slot = document.querySelector("[data-thread-composer-slot]");
    const overlay = document.querySelector('[data-testid="threadComposerOverlay"]');
    if (!(slot && overlay)) throw new Error("slot or overlay missing");
    const slotRect = slot.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    return {
      topDelta: Math.abs(slotRect.top - overlayRect.top),
      leftDelta: Math.abs(slotRect.left - overlayRect.left),
      widthDelta: Math.abs(slotRect.width - overlayRect.width),
      heightDelta: Math.abs(slotRect.height - overlayRect.height),
    };
  });

const activeElementInOverlay = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement &&
      active.closest('[data-testid="threadComposerOverlay"]') !== null
    );
  });

const overlayViewportTop = (page: Page) =>
  page.evaluate(() => {
    const host = [...document.querySelectorAll('[data-testid="threadComposerOverlay"]')].find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.style.display !== "none",
    );
    if (!host) throw new Error("no visible thread composer overlay");
    return host.getBoundingClientRect().top;
  });

test.describe("thread composer overlay continuity", () => {
  test("caret survives a concurrent same-thread reply and the overlay tracks its slot", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `overlay caret root ${marker}`;
    const arrivalText = `overlay caret arrival ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Overlay caret continuity",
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
      const pinnedTop = await overlayViewportTop(virtualPage);

      const { overlay: posterOverlay, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterOverlay.getByTestId("sendReplyButton").click();

      await expect(virtualPage.getByText(arrivalText, { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      expect(await activeElementInOverlay(virtualPage)).toBe(true);
      await virtualPage.keyboard.type("X", { delay: 30 });
      await expect(editor).toHaveText("helloX world");

      const alignment = await overlaySlotAlignment(virtualPage);
      expect(alignment.topDelta).toBeLessThanOrEqual(1);
      expect(alignment.leftDelta).toBeLessThanOrEqual(1);
      expect(alignment.widthDelta).toBeLessThanOrEqual(1);
      expect(alignment.heightDelta).toBeLessThanOrEqual(1);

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
    const rootText = `overlay mention root ${marker}`;
    const arrivalText = `overlay mention arrival ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Overlay mention continuity",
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
      const pinnedTop = await overlayViewportTop(virtualPage);

      const { overlay: posterOverlay, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterOverlay.getByTestId("sendReplyButton").click();

      await expect(virtualPage.getByText(arrivalText, { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      await expect(suggestionList).toBeVisible();
      expect(await activeElementInOverlay(virtualPage)).toBe(true);

      await virtualPage.keyboard.press("Escape");
      await expect(suggestionList).not.toBeVisible();

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });

  test("the subreply formatting toolbar stays in main content without releasing its overlay", async ({
    virtualPage,
  }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `overlay formatting root ${marker}`;
    const subreplyText = `overlay formatting subreply ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Overlay formatting menu",
      postContent: "Formatting menu fixture post.",
    });
    await sendTopLevelReply(virtualPage, rootText);

    await virtualPage.goto(postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);

    const { editor: firstEditor, overlay: firstOverlay } = await openThreadComposer(
      virtualPage,
      rootText,
    );
    await firstEditor.pressSequentially(subreplyText, { delay: 5 });
    await firstOverlay.getByTestId("sendReplyButton").click();
    await expect(virtualPage.getByText(subreplyText, { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    const { editor } = await openComposerOn(virtualPage, subreplyText);
    await editor.pressSequentially("format this reply", { delay: 5 });
    const pinnedTop = await overlayViewportTop(virtualPage);
    await doubleClickFirstEditorWord(editor);

    const toolbar = virtualPage.getByRole("toolbar", { name: "Text formatting" });
    await expectFloatingMenuInView(toolbar);
    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.keyboard.press("Tab");
    await expect(toolbar.getByRole("button", { name: "Text style" })).toBeFocused();
    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.keyboard.press("Escape");
    await expect(toolbar).not.toBeVisible();
    await expect(editor).toBeFocused();
    await expect(virtualPage.getByTestId("threadComposerOverlay")).toBeVisible();
    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await doubleClickFirstEditorWord(editor);
    await expectFloatingMenuInView(toolbar);
    await toolbar.getByRole("button", { name: "Bold" }).click();
    await expect(editor).toBeFocused();
    await expect(virtualPage.getByTestId("threadComposerOverlay")).toBeVisible();
    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);

    await virtualPage.getByTestId("postTitle").click();
    await expect(toolbar).not.toBeVisible();
  });

  test("sending your own reply keeps the composer pinned in place", async ({ virtualPage }) => {
    test.setTimeout(180_000);
    const marker = Date.now();
    const rootText = `overlay pin root ${marker}`;
    const sentText = `overlay pin sent ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Overlay own-send pinning",
      postContent: "Composer pinning fixture post.",
    });
    await seedFillerReplies(virtualPage, marker, 10);
    await sendTopLevelReply(virtualPage, rootText);

    await virtualPage.goto(postUrl, { waitUntil: "load" });
    await settleSurface(virtualPage, 1);

    const { overlay, editor } = await openThreadComposer(virtualPage, rootText);
    expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
    await editor.pressSequentially(sentText, { delay: 5 });
    const pinnedTop = await overlayViewportTop(virtualPage);

    await overlay.getByTestId("sendReplyButton").click();

    const sentRow = virtualPage.locator("[data-vrow-index]").getByText(sentText, { exact: true });
    await expect(sentRow).toBeVisible({ timeout: 30_000 });
    await virtualPage.waitForTimeout(600);

    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
    expect(await activeElementInOverlay(virtualPage)).toBe(true);

    const sentBottom = await sentRow.evaluate((element) => element.getBoundingClientRect().bottom);
    expect(sentBottom).toBeLessThanOrEqual((await overlayViewportTop(virtualPage)) + 2);

    await expectNoBoundary(virtualPage);
  });

  test("a keyboard send keeps a composer above later threads pinned", async ({ virtualPage }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `overlay splice root ${marker}`;
    const sentText = `overlay splice sent ${marker}`;

    const { postUrl } = await makePostThroughUI({
      page: virtualPage,
      circle: "frens",
      postTitle: "Overlay splice pinning",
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
    const pinnedTop = await overlayViewportTop(virtualPage);

    await virtualPage.keyboard.press("ControlOrMeta+Enter");

    const sentRow = virtualPage.locator("[data-vrow-index]").getByText(sentText, { exact: true });
    await expect(sentRow).toBeVisible({ timeout: 30_000 });
    await virtualPage.waitForTimeout(600);

    expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
    expect(await activeElementInOverlay(virtualPage)).toBe(true);

    await expectNoBoundary(virtualPage);
  });

  test("an open emoji picker survives a concurrent same-thread reply", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `overlay emoji root ${marker}`;
    const arrivalText = `overlay emoji arrival ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Overlay emoji continuity",
      postContent: "Composer continuity fixture post.",
    });

    try {
      await seedFillerReplies(poster, marker, 10);
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { overlay, editor } = await openThreadComposer(virtualPage, rootText);
      expect(await mainScrollSlack(virtualPage)).toBeGreaterThan(150);
      await editor.pressSequentially("emoji hold", { delay: 10 });
      await overlay.getByRole("button", { name: "Insert emoji" }).click();
      const search = virtualPage.getByPlaceholder("Search for an emoji...");
      await expect(search).toBeVisible({ timeout: 10_000 });
      await virtualPage.waitForTimeout(6000);
      const pinnedTop = await overlayViewportTop(virtualPage);

      const { overlay: posterOverlay, editor: posterEditor } = await openThreadComposer(
        poster,
        rootText,
      );
      await posterEditor.pressSequentially(arrivalText, { delay: 5 });
      await posterOverlay.getByTestId("sendReplyButton").click();

      const arrivalRow = virtualPage
        .locator("[data-vrow-index]")
        .getByText(arrivalText, { exact: true });
      await expect(arrivalRow).toBeVisible({ timeout: 30_000 });
      await virtualPage.waitForTimeout(600);

      expect(Math.abs((await overlayViewportTop(virtualPage)) - pinnedTop)).toBeLessThanOrEqual(2);
      await expect(search).toBeVisible();

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });

  test("a deleted thread root closes the composer and discards the draft", async ({
    browser,
    virtualPage,
  }) => {
    test.setTimeout(240_000);
    const marker = Date.now();
    const rootText = `overlay deletion root ${marker}`;
    const draftText = `overlay deletion draft ${marker}`;

    const posterContext = await newVirtualContext(browser);
    const poster = await posterContext.newPage();
    const { postUrl } = await makePostThroughUI({
      page: poster,
      circle: "frens",
      postTitle: "Overlay deletion close",
      postContent: "Composer deletion fixture post.",
    });

    try {
      await sendTopLevelReply(poster, rootText);

      await virtualPage.goto(postUrl, { waitUntil: "load" });
      await settleSurface(virtualPage, 1);

      const { overlay, editor } = await openThreadComposer(virtualPage, rootText);
      await editor.pressSequentially(draftText, { delay: 10 });

      const posterRoot = poster.getByText(rootText, { exact: true });
      await expect(posterRoot).toBeVisible({ timeout: 20_000 });
      await posterRoot.hover();
      await poster.waitForTimeout(600);
      await posterRoot.click({ button: "right" });
      await poster.getByRole("menuitem", { name: "Delete reply", exact: true }).click();
      await poster.getByRole("button", { name: "Delete my reply" }).click();

      await expect(overlay).toHaveCount(0, { timeout: 30_000 });
      await expect(virtualPage.getByText("This thread is no longer available")).toBeVisible({
        timeout: 10_000,
      });

      const draftLeaked = await virtualPage.evaluate(
        (markerText) =>
          Object.entries(localStorage).some(
            ([key, value]) => key.includes("::threadReply::") && value.includes(markerText),
          ),
        draftText,
      );
      expect(draftLeaked).toBe(false);

      await expectNoBoundary(virtualPage);
    } finally {
      await posterContext.close();
    }
  });
});
