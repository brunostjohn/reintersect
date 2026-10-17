import { expect } from "@playwright/test";
import {
  conversationIdFromPage,
  messageRows,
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

    const adminRows = messageRows(adminPage);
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

    const copyRows = messageRows(userPage);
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

  test("forks an earlier reply and continues privately", async ({
    adminPage,
    userPage,
    workspaceActors,
  }, testInfo) => {
    test.slow();

    const { conversationId: sourceId, prompt } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title: `Fork source ${shortId()}`,
    });
    const laterPrompt = `Later turn ${shortId()}`;

    await sendAgentPrompt(adminPage, laterPrompt);
    await expect(adminPage.locator("blockquote").getByText(laterPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(sourceId);
    await openSharedConversation(userPage, sourceId);

    const sourceRows = messageRows(userPage);

    await expect(sourceRows).toHaveCount(4, { timeout: 30_000 });
    await sourceRows.nth(1).hover();
    await expect(messageActionButton(sourceRows.nth(1), "Branch into new chat")).toBeVisible();
    await userPage.screenshot({ path: testInfo.outputPath("fork-desktop.png") });
    await userPage.setViewportSize({ width: 390, height: 844 });
    await sourceRows.nth(1).hover();
    await userPage.screenshot({ path: testInfo.outputPath("fork-phone.png") });
    await messageActionButton(sourceRows.nth(1), "Branch into new chat").click();
    await userPage.waitForURL(
      (url) => /\/agents\/[a-z0-9]{20,}$/.test(url.pathname) && !url.pathname.endsWith(sourceId),
      { timeout: 30_000 },
    );

    const forkId = conversationIdFromPage(userPage);
    const forkRows = messageRows(userPage);

    await expect(forkRows).toHaveCount(2, { timeout: 30_000 });
    await expect(userPage.locator("blockquote").getByText(prompt)).toBeVisible();
    await expect(userPage.getByText(laterPrompt, { exact: true })).toHaveCount(0);
    expect(await countConversationShares(forkId)).toBe(0);
    expect((await getConversationCopyMeta(forkId)).copiedFromId).toBe(sourceId);

    const continuedPrompt = `Fork continuation ${shortId()}`;

    await sendAgentPrompt(userPage, continuedPrompt);
    await expect(userPage.locator("blockquote").getByText(continuedPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(forkId);
    await expect(forkRows).toHaveCount(4, { timeout: 30_000 });
    await expect(messageRows(adminPage)).toHaveCount(4);
    await expect(adminPage.getByText(continuedPrompt, { exact: true })).toHaveCount(0);
  });

  test("copy link puts the conversation url on the clipboard", async ({
    adminPage,
    browserName,
    workspaceActors,
  }) => {
    test.skip(browserName !== "chromium", "Clipboard API is only supported in Chromium");
    test.slow();
    await adminPage.context().grantPermissions(["clipboard-read", "clipboard-write"]);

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

    await expect
      .poll(() => adminPage.evaluate(() => navigator.clipboard.readText()), { timeout: 15_000 })
      .toBe(`${new URL(adminPage.url()).origin}/agents/${conversationId}`);
  });
});
