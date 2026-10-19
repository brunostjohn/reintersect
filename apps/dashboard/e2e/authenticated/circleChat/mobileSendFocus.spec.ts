import { devices, expect } from "@playwright/test";
import { awaitServerMutations, conversationWith, dmComposer, shortId } from "$e2e/fixtures";
import {
  chatComposer,
  composerSendButton,
  composerTextbox,
  openCircleChat,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";

for (const surface of ["DM", "circle stream"] as const) {
  test(`mobile ${surface} keeps editor focus through repeated send taps`, async ({
    browser,
    workspaceActors,
    chatCircle,
  }) => {
    const context = await browser.newContext({
      ...devices["iPhone 13"],
      baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      if (surface === "DM") {
        await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
      } else {
        await openCircleChat({ page, circle: chatCircle });
      }

      const composer = surface === "DM" ? dmComposer(page) : chatComposer(page);
      const editor = composerTextbox(composer);
      const send = composerSendButton(composer);
      const content = `Mobile ${surface} ${shortId()}`;
      await editor.fill(content);
      await editor.evaluate((element) => {
        element.setAttribute("data-test-blurred", "false");
        element.addEventListener("blur", () => element.setAttribute("data-test-blurred", "true"));
      });

      await send.tap();

      await expect(page.getByText(content, { exact: true })).toBeVisible();
      await expect(editor).toHaveText("");
      await expect(editor).toBeFocused();
      await expect(editor).toHaveAttribute("data-test-blurred", "false");
      await awaitServerMutations(page);

      const next = `Another message ${shortId()}`;
      await page.keyboard.type(next);
      await expect(editor).toHaveText(next);
      await send.tap();
      await expect(page.getByText(next, { exact: true })).toBeVisible();
      await expect(editor).toBeFocused();
      await expect(editor).toHaveAttribute("data-test-blurred", "false");
      await awaitServerMutations(page);
    } finally {
      await settlePendingServerMutations(page);
      await context.close();
    }
  });
}
