import { type APIRequestContext, expect, type Page } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  createSharedEchoConversation,
  openSharedConversation,
  sharePill,
  sharedAgentTest as test,
} from "./helpers";

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const PUBLIC_CHAT_URL = /\/chat\/([A-Za-z0-9_-]{43})$/;

const publicLinkStatus = async (request: APIRequestContext, token: string) =>
  (await request.get(`${E2E_BACKEND_URL}/public-links/${token}`)).status();

const sharePopover = (page: Page) => page.getByTestId("shareConversationPopoverContent");

const publicLinkRow = (page: Page) => sharePopover(page).getByTestId("sharePublicLinkRow");

test.describe("agent chat public link", () => {
  test("the owner shares a chat publicly from the Share popover and a participant sees it", async ({
    adminPage,
    request,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title: `Public chat ${shortId()}`,
    });

    await sharePill(adminPage).click();
    await expect(publicLinkRow(adminPage)).toHaveRole("button");
    await expect(publicLinkRow(adminPage)).toContainText("Off");

    await publicLinkRow(adminPage).click();
    await expect(sharePopover(adminPage)).toBeHidden();

    const dialog = adminPage.getByRole("dialog", { name: "Share this chat publicly", exact: true });
    const field = dialog.getByRole("textbox", { name: "Public link", exact: true });

    await dialog.getByRole("button", { name: "Create link", exact: true }).click();
    await expect(field).toHaveValue(PUBLIC_CHAT_URL, { timeout: 15_000 });

    const url = await field.inputValue();
    const token = PUBLIC_CHAT_URL.exec(url)?.[1];

    if (token === undefined) throw new Error(`Expected a public chat URL, got ${url}`);

    await expect.poll(() => publicLinkStatus(request, token), { timeout: 15_000 }).toBe(200);

    await adminPage.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(sharePill(adminPage)).toHaveAccessibleDescription("Public link on");

    await sharePill(adminPage).click();
    await expect(publicLinkRow(adminPage)).toContainText("On");
    await adminPage.keyboard.press("Escape");
    await expect(sharePopover(adminPage)).toBeHidden();

    await openSharedConversation(userPage, conversationId);
    await expect(sharePill(userPage)).toHaveAccessibleDescription("Public link on", {
      timeout: 15_000,
    });

    await sharePill(userPage).click();
    await expect(publicLinkRow(userPage)).toContainText("On");
    await expect(publicLinkRow(userPage)).not.toHaveRole("button");
    await userPage.keyboard.press("Escape");
    await expect(sharePopover(userPage)).toBeHidden();
  });
});
