import type { Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  chatComposer,
  composerSendButton,
  messageEditedMarker,
  openCircleChat,
  streamMessage,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";

const listGeometry = (list: Locator) =>
  list.evaluate((element) => {
    const root = element.closest(".tiptapEditor");
    const item = element.querySelector("li");
    const paragraph = item?.querySelector("p");
    if (!(root && item && paragraph)) throw new Error("List content is missing");

    return {
      inset: item.getBoundingClientRect().left - root.getBoundingClientRect().left,
      textInset: paragraph.getBoundingClientRect().left - item.getBoundingClientRect().left,
      display: getComputedStyle(element).display,
      marker: getComputedStyle(element).listStyleType,
    };
  });

for (const width of [390, 1280]) {
  for (const tag of ["ul", "ol"]) {
    for (const trailingParagraph of [false, true]) {
      test(`${tag} stays aligned through editing at ${width}px, trailing paragraph: ${trailingParagraph}`, async ({
        adminPage,
        chatCircle,
      }, testInfo) => {
        await adminPage.setViewportSize({ width, height: 900 });
        await openCircleChat({ page: adminPage, circle: chatCircle });

        const text = `List alignment ${shortId()}`;
        const composer = chatComposer(adminPage);
        const input = composer.getByRole("textbox");
        await input.click();
        await input.evaluate(
          (element, fixture) => {
            const clipboardData = new DataTransfer();
            clipboardData.setData(
              "text/html",
              `<p>${fixture.text}</p><${fixture.tag}${fixture.tag === "ol" ? ' start="9"' : ""}><li><p>First item</p></li><li><p>A longer second item that wraps on a phone and keeps its text aligned.</p></li></${fixture.tag}>${fixture.trailingParagraph ? "<p>Closing paragraph</p>" : ""}`,
            );
            element.dispatchEvent(
              new ClipboardEvent("paste", {
                bubbles: true,
                cancelable: true,
                clipboardData,
              }),
            );
          },
          { tag, text, trailingParagraph },
        );
        await expect(input.locator(tag)).toBeVisible();
        await composerSendButton(composer).click();

        const row = streamMessage(adminPage, text);
        const list = row.locator(`[data-chat-body] ${tag}`);
        await expect(list).toBeVisible();
        const before = await listGeometry(list);
        expect(before).toMatchObject({
          inset: tag === "ul" ? 16 : 0,
          display: tag === "ul" ? "block" : "grid",
          marker: tag === "ul" ? "disc" : "decimal",
        });
        if (tag === "ol") {
          expect(before.textInset).toBeGreaterThan(16);
          expect(before.textInset).toBeLessThan(32);
        } else {
          expect(before.textInset).toBe(0);
        }

        await row.getByText(text, { exact: true }).click({ button: "right" });
        await adminPage
          .getByRole("menuitem", { name: "Edit", exact: true })
          .or(adminPage.getByRole("dialog").getByRole("button", { name: "Edit", exact: true }))
          .click();
        const editor = row.getByRole("textbox");
        await expect(editor).toBeVisible();
        expect(await listGeometry(editor.locator(tag))).toEqual(before);
        await editor.locator("li p").last().click();
        await editor.press("End");
        await editor.pressSequentially(" Updated.");
        await row.getByRole("button", { name: /to save$/ }).click();

        await expect(editor).toHaveCount(0);
        await expect(row).toContainText("Updated.");
        await expect(messageEditedMarker(row)).toBeVisible();
        expect(await listGeometry(list)).toEqual(before);
        const placement = await row.evaluate((element) => {
          const marker = element.querySelector("[data-chat-edited]");
          const last = element.querySelector("[data-chat-body] .tiptapEditor")?.lastElementChild;
          if (!(marker && last)) throw new Error("Edited message is missing");

          return {
            markerTop: marker.getBoundingClientRect().top,
            lastTop: last.getBoundingClientRect().top,
            lastBottom: last.getBoundingClientRect().bottom,
          };
        });

        if (trailingParagraph) {
          expect(Math.abs(placement.markerTop - placement.lastTop)).toBeLessThan(5);
        } else {
          expect(placement.markerTop).toBeGreaterThanOrEqual(placement.lastBottom);
        }
        await testInfo.attach("edited-list", {
          body: await row.screenshot({ path: testInfo.outputPath("edited-list.png") }),
          contentType: "image/png",
        });

        await row.getByText(text, { exact: true }).click({ button: "right" });
        await adminPage
          .getByRole("menuitem", { name: "Edit", exact: true })
          .or(adminPage.getByRole("dialog").getByRole("button", { name: "Edit", exact: true }))
          .click();
        await expect(editor).toBeVisible();
        expect(await listGeometry(editor.locator(tag))).toEqual(before);
        await editor.press("Escape");
        await expect(editor).toHaveCount(0);
        expect(await listGeometry(list)).toEqual(before);
      });
    }
  }
}
