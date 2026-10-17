import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { attachFile, shortId } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  chatComposer,
  circleChatTest,
  openCircleChat,
  sendChatMessage,
  streamMessage,
} from "$e2e/fixtures/circleChat";

const test = circleChatTest.extend({
  adminContext: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      deviceScaleFactor: 2,
      storageState: workspaceActors.adminStorageState,
    });

    await use(context);
    await context.close();
  },
});

test("chat images select transformed variants for the rendered size and pixel density", async ({
  adminPage,
  browser,
  chatCircle,
  workspaceActors,
}, testInfo) => {
  test.setTimeout(180_000);

  await openCircleChat({ page: adminPage, circle: chatCircle });

  const encoded = await adminPage.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const context = canvas.getContext("2d");

    if (!context) throw new Error("Canvas 2D context is unavailable");

    context.fillStyle = "#f8fafc";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#0f172a";
    context.font = "48px sans-serif";
    context.fillText("Screenshot text should stay readable in chat", 64, 180);

    return canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
  });
  const fileName = `chat-image-${shortId()}.png`;
  const filePath = testInfo.outputPath(fileName);
  await writeFile(filePath, Buffer.from(encoded, "base64"));

  const composer = chatComposer(adminPage);
  await attachFile({
    page: adminPage,
    filePath,
    attachButton: composer.getByRole("button", { name: "Attach files", exact: true }),
  });

  const messageText = `Image detail ${shortId()}`;
  await sendChatMessage({ composer, text: messageText });

  const image = streamMessage(adminPage, messageText).getByRole("img", { name: fileName });
  await expect(image).toBeVisible();

  for (const viewport of [DESKTOP_CONTEXT_OPTIONS.viewport, { width: 390, height: 844 }]) {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      viewport,
      deviceScaleFactor: 2,
      storageState: workspaceActors.adminStorageState,
    });

    try {
      const page = await context.newPage();
      await openCircleChat({ page, circle: chatCircle });

      const rendition = streamMessage(page, messageText).getByRole("img", { name: fileName });
      await expect(rendition).toBeVisible({ timeout: 30_000 });
      await expect(rendition).toHaveAttribute("srcset", /w=1536&f=webp 1536w/);
      await expect(rendition).toHaveAttribute("sizes", /^\d+px$/);
      await rendition.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          rendition.evaluate((element: HTMLImageElement) => {
            if (!element.currentSrc) return false;

            const selectedWidth = Number(new URL(element.currentSrc).searchParams.get("w"));
            const bounds = element.getBoundingClientRect();
            const sourceWidth = Math.max(
              bounds.width,
              (bounds.height * element.naturalWidth) / element.naturalHeight,
            );
            const requiredWidth = Math.min(1920, sourceWidth * window.devicePixelRatio);

            return element.complete && element.naturalWidth > 0 && selectedWidth >= requiredWidth;
          }),
        )
        .toBe(true);
      await expect
        .poll(
          async () => {
            const source = await rendition.evaluate(
              (element: HTMLImageElement) => element.currentSrc,
            );
            const response = await context.request.get(source);

            return response.headers()["content-type"];
          },
          { timeout: 90_000 },
        )
        .toContain("image/webp");
    } finally {
      await context.close();
    }
  }
});
