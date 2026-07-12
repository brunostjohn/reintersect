import { expect } from "@playwright/test";
import { fillEditor, makeCircle, shortId, test } from "$e2e/fixtures";

const selectRenderedPostBody = () => {
  const container = document.querySelector('[data-testid="postContent"] .read-only');
  const selection = window.getSelection();
  if (!(container && selection)) throw new Error("rendered post content not found");
  const range = document.createRange();
  range.selectNodeContents(container);
  selection.removeAllRanges();
  selection.addRange(range);
};

test.describe("Rich text copy/paste round-trip", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Clipboard shortcuts are only reliable in Chromium",
  );

  test("copying rendered post content into the reply composer preserves formatting", async ({
    adminPage,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    // Compose a post with heading + bold + list via editor input rules.
    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const title = `Copy fidelity ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });

    const contentEditor = adminPage.getByTestId("contentEditor");
    const editorTextbox = contentEditor.getByRole("textbox");
    await editorTextbox.click();
    await editorTextbox.pressSequentially("## External signals\n");
    await editorTextbox.pressSequentially("**Hiring pace** is accelerating\n");
    await editorTextbox.pressSequentially("- first item\n");
    await editorTextbox.pressSequentially("second item");

    await expect(contentEditor.locator("h2.tiptap-heading")).toContainText("External signals");
    await expect(contentEditor.locator("strong")).toContainText("Hiring pace");
    await expect(contentEditor.locator("ul li p")).toHaveCount(2);

    await dialog.getByRole("button", { name: /^Post$/ }).click();
    await dialog.waitFor({ state: "hidden" });
    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${slug}/conversation/.+`));

    const postContent = adminPage.getByTestId("postContent");
    await expect(postContent.locator("h2.tiptap-heading")).toContainText("External signals");

    // The copy interceptor writes canonical flavors. Asserted via a synthetic
    // ClipboardEvent (headless Chromium's async clipboard API is unreliable).
    await adminPage.evaluate(selectRenderedPostBody);
    const interceptedPayload = await adminPage.evaluate(() => {
      const clipboardData = new DataTransfer();
      const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
      const container = document.querySelector('[data-testid="postContent"] .read-only');
      if (!container) throw new Error("rendered post content not found");
      container.dispatchEvent(event);
      return {
        html: clipboardData.getData("text/html"),
        text: clipboardData.getData("text/plain"),
        prevented: event.defaultPrevented,
      };
    });

    expect(interceptedPayload.prevented).toBe(true);
    expect(interceptedPayload.html).toContain('data-rei-content="1"');
    expect(interceptedPayload.html).toContain('<h2 class="tiptap-heading">External signals</h2>');
    expect(interceptedPayload.html).toContain("<strong>Hiring pace</strong>");
    expect(interceptedPayload.html).not.toContain("font-weight");
    expect(interceptedPayload.text).toContain("External signals\n");

    // Real round-trip: select the read-only body, Cmd+C, paste into the reply composer.
    await adminPage.evaluate(selectRenderedPostBody);
    await adminPage.keyboard.press("ControlOrMeta+c");

    const replyComposer = adminPage.locator("svelte=CreateNewPostReply");
    const replyTextbox = replyComposer.getByRole("textbox");
    await replyTextbox.click();
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(replyTextbox.locator("h2.tiptap-heading")).toHaveText("External signals");
    await expect(replyTextbox.locator("strong")).toContainText("Hiring pace");
    await expect(replyTextbox.locator("ul li p")).toHaveCount(2);
    // Regression guard: the bold label must not merge with the following text.
    // Scoped to single blocks — the container's textContent concatenates sibling
    // blocks without separators, so it would always contain "signalsHiring".
    await expect(
      replyTextbox.locator("p").filter({ hasText: /^Hiring pace is accelerating$/ }),
    ).toBeVisible();
    await expect(
      replyTextbox.locator("p, h1, h2, h3").filter({ hasText: /signalsHiring/ }),
    ).toHaveCount(0);

    // Cleanup: delete the post, then the circle.
    await adminPage.locator("svelte=PostActionsDropdown").click();
    await adminPage.getByRole("menuitem", { name: /delete/i }).waitFor();
    await adminPage.getByRole("menuitem", { name: /delete/i }).click();
    await adminPage.getByRole("alertdialog").waitFor();
    await adminPage
      .locator("svelte=alert-dialog-action")
      .filter({ hasText: /Delete/i })
      .first()
      .click();
    await expect(adminPage).toHaveURL(`/circles/${slug}`, { timeout: 10_000 });

    await deleteCircle();
  });
});
