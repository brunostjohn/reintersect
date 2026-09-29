import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { type Browser, expect, type Page } from "@playwright/test";
import {
  conversationWith,
  isolatedTest,
  sendMessage,
  settlePendingServerMutations,
  shortId,
} from "$e2e/fixtures";

const test = isolatedTest;

const withMobileDmPage = async (
  browser: Browser,
  workspaceActors: WorkspaceActors,
  run: (page: Page) => Promise<void>,
) => {
  const context = await browser.newContext({
    baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
    hasTouch: true,
    isMobile: true,
    storageState: workspaceActors.adminStorageState,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();

  try {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({ page });
    await run(page);
  } finally {
    await settlePendingServerMutations(page);
    await context.close();
  }
};

test.describe("Sending messages", () => {
  test("admin can send a message to a user", async ({ adminPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const content = `Hello from admin ${shortId()}`;
    await sendMessage({ page: adminPage, content });

    await expect(adminPage.getByText(content)).toBeVisible();
  });

  test("user receives a message sent by admin", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const content = `Cross-user msg ${shortId()}`;
    await sendMessage({ page: adminPage, content });

    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: userPage,
    });

    await expect(userPage.getByText(content)).toBeVisible();
  });

  test("both users can exchange messages", async ({ adminPage, userPage, workspaceActors }) => {
    const adminMsg = `Admin says ${shortId()}`;
    const userMsg = `User says ${shortId()}`;

    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });
    await sendMessage({ page: adminPage, content: adminMsg });

    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: userPage,
    });
    await expect(userPage.getByText(adminMsg)).toBeVisible();
    await sendMessage({ page: userPage, content: userMsg });

    await expect(adminPage.getByText(userMsg)).toBeVisible();
  });

  test("empty message cannot be sent", async ({ adminPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const sendButton = adminPage.getByTestId("sendMessageButton");
    await expect(sendButton).toBeDisabled();
  });

  test("desktop Enter sends without inserting a new paragraph", async ({
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const content = `Desktop keyboard send ${shortId()}`;
    const editor = adminPage.getByRole("textbox");
    await editor.fill(content);

    const paragraphCount = await editor.evaluate((element) => {
      element.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" }),
      );
      return element.querySelectorAll("p").length;
    });

    expect(paragraphCount).toBe(1);
    await expect(editor).toHaveText("");
    await expect(adminPage.getByText(content)).toBeVisible();
  });

  test("mobile sends on the first tap", async ({ browser, workspaceActors }) => {
    await withMobileDmPage(browser, workspaceActors, async (page) => {
      const content = `Immediate mobile send ${shortId()}`;
      const editor = page.getByRole("textbox");
      const sendButton = page.getByTestId("sendMessageButton");
      const sendButtonBox = await sendButton.boundingBox();
      if (!sendButtonBox) throw new Error("Send button has no touch target");

      await editor.fill(content);
      await expect(sendButton).toBeEnabled();
      await page.touchscreen.tap(
        sendButtonBox.x + sendButtonBox.width / 2,
        sendButtonBox.y + sendButtonBox.height / 2,
      );

      await expect(page.getByText(content)).toBeVisible();
    });
  });

  test("mobile keeps the composer focused after tapping send", async ({
    browser,
    workspaceActors,
  }) => {
    await withMobileDmPage(browser, workspaceActors, async (page) => {
      const content = `Keep mobile focus ${shortId()}`;
      const editor = page.getByRole("textbox");
      const sendButton = page.getByTestId("sendMessageButton");

      await editor.fill(content);
      await expect(sendButton).toBeEnabled();
      await sendButton.tap();

      await expect(page.getByText(content)).toBeVisible();
      await expect(editor).toBeFocused();
    });
  });

  test("mobile Enter adds a new paragraph instead of sending", async ({
    browser,
    workspaceActors,
  }) => {
    await withMobileDmPage(browser, workspaceActors, async (page) => {
      const content = `Mobile multiline ${shortId()}`;
      const editor = page.getByRole("textbox");
      await editor.fill(content);
      await editor.press("Enter");

      await expect(editor).toContainText(content);
      await expect(editor.locator("p")).toHaveCount(2);
    });
  });
});
