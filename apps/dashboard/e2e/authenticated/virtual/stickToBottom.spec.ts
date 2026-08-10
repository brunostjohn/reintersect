import type { Page } from "@playwright/test";
import {
  DISCUSSION_THREAD_URL,
  expect,
  expectNoBoundary,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

const bottomGap = (page: Page) =>
  page.evaluate(() => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    return Math.round(main.scrollHeight - main.scrollTop - main.clientHeight);
  });

const sendReply = async (poster: Page, text: string) => {
  const editor = poster.locator(".ProseMirror[contenteditable=true]").last();
  await editor.click();
  await editor.pressSequentially(text, { delay: 15 });
  await poster.keyboard.press("Enter");
  await poster.waitForTimeout(1200);
};

test("thread sticks to bottom while typing and holds when parked above", async ({
  virtualContext,
  virtualPage,
}) => {
  test.setTimeout(150_000);
  await virtualPage.goto(DISCUSSION_THREAD_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  const poster = await virtualContext.newPage();
  await poster.goto(DISCUSSION_THREAD_URL, { waitUntil: "load" });
  await settleSurface(poster);

  await virtualPage.evaluate(() => {
    const main = document.getElementById("main-content");
    if (main) main.scrollTop = main.scrollHeight;
  });
  await virtualPage.waitForTimeout(1500);
  const watcherEditor = virtualPage.locator(".ProseMirror[contenteditable=true]").last();
  await watcherEditor.click();
  await watcherEditor.pressSequentially("thinking about a reply", { delay: 20 });

  await sendReply(poster, "stick test one");
  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(40);
  await sendReply(poster, "stick test two");
  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(40);

  await virtualPage.keyboard.press("Escape");
  await virtualPage.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  await virtualPage.waitForTimeout(6500);
  await virtualPage.evaluate(() => {
    const main = document.getElementById("main-content");
    if (main) main.scrollTop = 5000;
  });
  await virtualPage.waitForTimeout(800);
  const parkedTop = await virtualPage.evaluate(() => {
    const main = document.getElementById("main-content");
    return Math.round(main?.scrollTop ?? 0);
  });

  await sendReply(poster, "hold test");
  const afterTop = await virtualPage.evaluate(() => {
    const main = document.getElementById("main-content");
    return Math.round(main?.scrollTop ?? 0);
  });
  expect(Math.abs(afterTop - parkedTop)).toBeLessThanOrEqual(30);

  await expectNoBoundary(virtualPage);
});
