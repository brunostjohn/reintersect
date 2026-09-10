import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { type Browser, devices, expect, type Locator, type Page } from "@playwright/test";
import {
  conversationWith,
  createCircle,
  createCommentThread,
  createPost,
  isolatedTest,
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

const typeCollectingEditorTops = async (editor: Locator, characters: string) => {
  const tops: number[] = [];
  for (const character of characters) {
    await editor.pressSequentially(character);
    const box = await editor.boundingBox();
    expect(box).not.toBeNull();
    if (box) tops.push(box.y);
  }
  return tops;
};

const expectSteady = (tops: number[]) => {
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
};

test.describe("Mobile keyboard typing stability", () => {
  test("DM field lifts above the keyboard and stays still on the second line", async ({
    browser,
    workspaceActors,
  }) => {
    await withMobileKeyboardContext({
      browser,
      workspaceActors,
      run: async (page) => {
        await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });

        const editor = page.getByRole("textbox");
        await editor.click();
        await openKeyboard(page);

        const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
        const sendButton = page.getByTestId("sendMessageButton");
        await expect
          .poll(async () => {
            const box = await sendButton.boundingBox();
            return box ? box.y + box.height : Number.POSITIVE_INFINITY;
          })
          .toBeLessThanOrEqual(keyboardTop + 1);

        await editor.pressSequentially(WRAPPING_TEXT);
        const editorBox = await editor.boundingBox();
        expect(editorBox).not.toBeNull();
        if (editorBox) expect(editorBox.height).toBeGreaterThan(30);

        const tops = await typeCollectingEditorTops(editor, "steady as we type");
        expectSteady(tops);

        const scrollY = await page.evaluate(() => window.scrollY);
        expect(scrollY).toBe(0);
      },
    });
  });

  test("reply field scrolls clear of the keyboard and stays still on the second line", async ({
    browser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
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

          const composer = page.locator("svelte=CreateNewPostReply");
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

          const tops = await typeCollectingEditorTops(editor, "steady as we type");
          expectSteady(tops);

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
          await reply.click({ button: "right" });
          await page.getByRole("menuitem", { name: "Reply", exact: true }).click();

          const overlay = page.getByTestId("threadComposerOverlay");
          const editor = overlay.getByRole("textbox");
          await expect(editor).toBeFocused();
          await openKeyboard(page);
          await editor.pressSequentially(WRAPPING_TEXT);

          const keyboardTop = VIEWPORT.height - KEYBOARD_INSET;
          const attachButton = overlay.getByRole("button", { name: "Attach file" });
          const sendButton = overlay.getByTestId("sendReplyButton");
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

          const pinnedTop = await overlay.evaluate(
            (element) => element.getBoundingClientRect().top,
          );
          const tops = await typeCollectingEditorTops(editor, "steady as we type");
          expectSteady(tops);
          await expect
            .poll(() => overlay.evaluate((element) => element.getBoundingClientRect().top))
            .toBeCloseTo(pinnedTop, 0);
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
        },
      });
    } finally {
      await post.deletePost();
      await circle.deleteCircle();
    }
  });
});
