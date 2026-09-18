import { expect } from "@playwright/test";
import {
  conversationIdFromPage,
  sendAgentPrompt,
  titlePattern,
} from "$e2e/authenticated/agents/helpers";
import {
  conversationListRow,
  createSharedEchoConversation,
  messageActionButton,
  openSharedConversation,
  shareAccessRow,
  sharePill,
  stopSharingButton,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  clickEmojiPickerButton,
  countConversationShares,
  getConversationCopyMeta,
  getConversationReactions,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";

test.describe("conversation copies", () => {
  test("a grantee's copy strips shares and reactions but keeps attribution", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Copy source ${shortId()}`;
    const { conversationId: sourceId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await openSharedConversation(userPage, sourceId);

    const reply = `Copied turn ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(sourceId);

    const adminRows = adminPage.locator("[data-permalink-ring]");
    await expect(adminRows).toHaveCount(4, { timeout: 15_000 });
    await adminRows.nth(3).hover();
    await messageActionButton(
      adminRows.nth(3).getByTestId("assistantMessageActions"),
      "Add reaction",
    ).click();
    await clickEmojiPickerButton(adminPage, "👍");
    await expect
      .poll(async () => (await getConversationReactions(sourceId)).length, { timeout: 30_000 })
      .toBe(1);

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });

    const sourceRow = conversationListRow(userPage, sourceId);
    await expect(sourceRow).toBeVisible({ timeout: 15_000 });
    await sourceRow.getByRole("button", { name: "Conversation actions" }).click();
    await userPage.getByRole("menuitem", { name: "Make a copy" }).click();

    await userPage.waitForURL(
      (url) => /\/agents\/[a-z0-9]{20,}$/.test(url.pathname) && !url.pathname.endsWith(sourceId),
      { timeout: 30_000 },
    );

    const copyId = conversationIdFromPage(userPage);
    await expect(userPage).toHaveTitle(titlePattern(`Copy of ${title}`), { timeout: 15_000 });

    const chip = userPage.getByRole("link", { name: "Copied from a shared conversation" });
    await expect(chip).toBeVisible({ timeout: 15_000 });
    await expect(chip).toHaveAttribute("href", `/agents/${sourceId}`);

    const copyRows = userPage.locator("[data-permalink-ring]");
    await expect(copyRows).toHaveCount(4, { timeout: 15_000 });
    await expect(
      copyRows.nth(2).getByText(workspaceActors.user.name, { exact: true }),
    ).toBeVisible();

    expect(await countConversationShares(copyId)).toBe(0);
    expect(await getConversationReactions(copyId)).toHaveLength(0);

    const copyMeta = await getConversationCopyMeta(copyId);
    expect(copyMeta.copiedFromId).toBe(sourceId);
    expect(copyMeta.hasMultipleParticipants).toBe(true);

    await sharePill(userPage).click();
    await expect(userPage.getByRole("button", { name: "Add people or circles" })).toBeVisible();
    await expect(shareAccessRow(userPage, workspaceActors.user.name)).toContainText("Owner");
    await expect(userPage.getByTestId("shareAccessRow")).toHaveCount(1);
    await userPage.keyboard.press("Escape");

    await chip.click();
    await expect(userPage).toHaveURL(new RegExp(`/agents/${sourceId}$`), { timeout: 15_000 });

    await userPage.goto(`/agents/${copyId}`, { waitUntil: "load" });
    await sharePill(adminPage).click();
    await stopSharingButton(adminPage, workspaceActors.user.name).click();
    await expect.poll(() => countConversationShares(sourceId), { timeout: 30_000 }).toBe(0);
    await adminPage.keyboard.press("Escape");

    await userPage.reload({ waitUntil: "load" });
    await expect(
      userPage.getByText("Copied from a shared conversation", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      userPage.getByRole("link", { name: "Copied from a shared conversation" }),
    ).toHaveCount(0);
  });

  test("copy link puts the conversation url on the clipboard", async ({
    adminPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Copy link ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await adminPage.goto("/agents/all", { waitUntil: "load" });

    const row = conversationListRow(adminPage, conversationId);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await adminPage.getByRole("menuitem", { name: "Copy link" }).click();

    await expect(adminPage.getByText("Link copied").first()).toBeVisible({ timeout: 15_000 });
  });
});
