import { expect, type Page } from "@playwright/test";
import { messageRows } from "$e2e/authenticated/agents/helpers";
import {
  createEchoConversation,
  messageActionButton,
  settleExpectedRejections,
  sharePill,
  shareWithMember,
  stopSharingButton,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import { clickEmojiPickerButton, getConversationReactions, shortId } from "$e2e/fixtures";

const reactionChip = (page: Page, rowIndex: number, label: string) =>
  messageRows(page).nth(rowIndex).getByRole("button", { name: label, exact: true });

test.describe("reactions on shared conversations", () => {
  test("gate, both message kinds, cross-context sync, frozen unshare", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Reactions ${shortId()}`;
    const { conversationId } = await createEchoConversation({ page: adminPage, title });

    const adminAssistantToolbar = messageRows(adminPage)
      .nth(1)
      .getByTestId("assistantMessageActions");
    await expect(messageActionButton(adminAssistantToolbar, "Add reaction")).toHaveCount(0);
    await expect(messageRows(adminPage).nth(1).locator("svelte=AgentMessageReactions")).toHaveCount(
      0,
    );

    await shareWithMember({ page: adminPage, granteeName: workspaceActors.user.name });
    await expect(messageActionButton(adminAssistantToolbar, "Add reaction")).toHaveCount(1, {
      timeout: 15_000,
    });

    await messageRows(adminPage).nth(1).hover();
    await messageActionButton(adminAssistantToolbar, "Add reaction").click();
    await clickEmojiPickerButton(adminPage, "👍");
    await expect(
      reactionChip(adminPage, 1, "Remove 👍 reaction. 1 person has reacted."),
    ).toBeVisible({ timeout: 15_000 });

    await userPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await expect(messageRows(userPage)).toHaveCount(2, { timeout: 15_000 });

    const userJoinChip = reactionChip(userPage, 1, "Add 👍 reaction. 1 person has reacted.");
    await expect(userJoinChip).toBeVisible({ timeout: 15_000 });
    await expect(userJoinChip).toHaveAttribute("aria-pressed", "false");
    await userJoinChip.click();

    await expect(
      reactionChip(userPage, 1, "Remove 👍 reaction. 2 people have reacted."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      reactionChip(adminPage, 1, "Remove 👍 reaction. 2 people have reacted."),
    ).toBeVisible({ timeout: 15_000 });

    await expect(messageActionButton(adminAssistantToolbar, "Add reaction")).toHaveCount(0);
    await expect(
      messageActionButton(
        messageRows(adminPage).nth(1).locator("svelte=AgentMessageReactions"),
        "Add reaction",
      ),
    ).toHaveCount(1);

    const userMessageToolbar = messageRows(userPage).nth(0).getByTestId("userMessageActions");
    await messageRows(userPage).nth(0).hover();
    await messageActionButton(userMessageToolbar, "Add reaction").click();
    await clickEmojiPickerButton(userPage, "😂");
    await expect(
      reactionChip(userPage, 0, "Remove 😂 reaction. 1 person has reacted."),
    ).toBeVisible({ timeout: 15_000 });
    await expect(reactionChip(adminPage, 0, "Add 😂 reaction. 1 person has reacted.")).toBeVisible({
      timeout: 15_000,
    });

    await messageActionButton(
      messageRows(userPage).nth(1).locator("svelte=AgentMessageReactions"),
      "Add reaction",
    ).click();
    await clickEmojiPickerButton(userPage, "❤️");
    await expect(reactionChip(userPage, 1, "Remove ❤️ reaction. 1 person has reacted.")).toBeVisible(
      { timeout: 15_000 },
    );

    await reactionChip(userPage, 1, "Remove 👍 reaction. 2 people have reacted.").click();
    await expect(reactionChip(userPage, 1, "Add 👍 reaction. 1 person has reacted.")).toBeVisible({
      timeout: 15_000,
    });

    await expect
      .poll(async () => (await getConversationReactions(conversationId)).length, {
        timeout: 30_000,
      })
      .toBe(3);

    await sharePill(adminPage).click();
    await stopSharingButton(adminPage, workspaceActors.user.name).click();
    await expect
      .poll(async () => (await getConversationReactions(conversationId)).length, {
        timeout: 30_000,
      })
      .toBe(3);
    await adminPage.keyboard.press("Escape");

    const frozenOwnChip = reactionChip(adminPage, 1, "Remove 👍 reaction. 1 person has reacted.");
    await expect(frozenOwnChip).toBeVisible({ timeout: 15_000 });
    await expect(messageActionButton(adminAssistantToolbar, "Add reaction")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(
      messageActionButton(
        messageRows(adminPage).nth(1).locator("svelte=AgentMessageReactions"),
        "Add reaction",
      ),
    ).toHaveCount(0, { timeout: 15_000 });

    await expect(reactionChip(adminPage, 1, "❤️ reaction. 1 person has reacted.")).toBeVisible();

    await frozenOwnChip.click();
    await expect(reactionChip(adminPage, 1, "👍 reaction. 0 people have reacted.")).toHaveCount(0);
    await expect
      .poll(async () => (await getConversationReactions(conversationId)).length, {
        timeout: 30_000,
      })
      .toBe(2);
    await userPage.goto("/", { waitUntil: "load" });
    await settleExpectedRejections(userPage);
  });
});
