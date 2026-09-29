import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  shortId,
  testFilePath,
  testImagePath,
  testPdfPath,
} from "$e2e/fixtures";
import {
  countDraftUploads,
  getConversationAttachments,
  getConversationMessageCounts,
  getDraftAttachments,
  setDraftAttachmentStatus,
  withConversationWriteHeld,
} from "$e2e/fixtures/agentAttachments";
import { getQueuedMessages } from "$e2e/fixtures/agentQueue";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentComposerInput,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

const IMAGE_NAME = "gooseProfile.png";
const TEXT_NAME = "test-file.txt";
const PDF_NAME = "sample.pdf";
const DROPPED_NAME = "dropped.txt";
const UNFINISHED_PREFIX = "unfinished/";

const attachmentRail = (page: Page) => page.getByRole("list", { name: "Attachments" });

const attachmentTiles = (page: Page) => attachmentRail(page).getByRole("listitem");

const railText = (page: Page, fileName: string) =>
  attachmentRail(page).getByText(fileName, { exact: true });

const railImage = (page: Page, fileName: string) =>
  attachmentRail(page).getByRole("img", { name: fileName, exact: true });

const removeAttachmentButton = (page: Page, fileName: string) =>
  attachmentRail(page).getByRole("button", { name: `Remove ${fileName}`, exact: true });

const attachFiles = (page: Page, filePaths: readonly string[]) =>
  page.getByLabel("Choose attachments").setInputFiles([...filePaths]);

const expectAttachmentsUploaded = async (page: Page) => {
  const send = sendMessageButton(page);

  await expect(send).toBeVisible({ timeout: 30_000 });
  await expect(send).not.toHaveAttribute("title", { timeout: 30_000 });
  await expect(attachmentRail(page).getByText("Upload failed")).toHaveCount(0);
};

const removeAttachment = async (page: Page, fileName: string) => {
  const remove = removeAttachmentButton(page, fileName);

  await remove.hover();
  await remove.click();
  await expect(remove).toHaveCount(0);
};

const queuedMessages = (page: Page) => page.getByTestId("agentQueuedMessage");

const queueMessageButton = (page: Page) =>
  page.getByRole("button", { name: "Queue message", exact: true });

const expectQueueUploadsSettled = async (page: Page) => {
  const queue = queueMessageButton(page);

  await expect(queue).toBeVisible({ timeout: 30_000 });
  await expect(queue).not.toHaveAttribute("title", "Attachments are still uploading", {
    timeout: 30_000,
  });
  await expect(attachmentRail(page).getByText("Upload failed")).toHaveCount(0);
};

const startSlowTurn = async (page: Page) => {
  await openAgentComposer(page);
  await pickAgentModel(page, "Fixture: Slow stream");

  await sendAgentPrompt(page, `Attachment hold ${shortId()}`);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
  await expect(stopGeneratingButton(page)).toBeVisible({ timeout: 30_000 });

  return conversationIdFromPage(page);
};

const createEchoConversation = async (page: Page, prompt: string) => {
  await openAgentComposer(page);
  await pickAgentModel(page, "Fixture: Echo");

  await sendAgentPrompt(page, prompt);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
  await expect(page.locator("blockquote").getByText(prompt)).toBeVisible({ timeout: 30_000 });
  await expect(sendMessageButton(page)).toBeVisible({ timeout: 30_000 });
  await awaitServerMutations(page);

  return conversationIdFromPage(page);
};

const openConversationFromSidebar = async (page: Page, conversationId: string) => {
  const link = page
    .getByTestId("agentsSidebar")
    .locator(`a[data-testid="agentButton"][href="/agents/${conversationId}"]`);

  await expect(link).toBeVisible({ timeout: 30_000 });
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/agents/${conversationId}$`));
  await expect(agentComposerInput(page)).toBeEditable();
};

test.describe("agent composer attachments", () => {
  test("renders attachment sends before the server commits and preserves a newer draft", async ({
    adminPage,
  }) => {
    const conversationId = await createEchoConversation(
      adminPage,
      `Optimistic carrier ${shortId()}`,
    );
    await attachFiles(adminPage, [testFilePath, testImagePath]);
    await expectAttachmentsUploaded(adminPage);

    const prompt = `Immediate attachments ${shortId()}`;
    const newerDraft = `Keep this newer draft ${shortId()}`;
    const sentMessage = adminPage.locator("svelte=UserMessage").filter({ hasText: prompt });

    await withConversationWriteHeld(conversationId, async () => {
      await sendAgentPrompt(adminPage, prompt);

      await expect(sentMessage).toBeVisible();
      await expect(sentMessage.getByRole("img", { name: IMAGE_NAME, exact: true })).toBeVisible();
      await expect(sentMessage.getByText(TEXT_NAME, { exact: true })).toBeVisible();
      await expect(attachmentRail(adminPage)).toHaveCount(0);
      await expect(agentComposerInput(adminPage)).toBeEmpty();
      expect(await getConversationAttachments(conversationId)).toEqual([]);

      await agentComposerInput(adminPage).fill(newerDraft);
    });

    await awaitServerMutations(adminPage);
    await expect
      .poll(async () => (await getConversationAttachments(conversationId)).length)
      .toBe(2);
    await expect(agentComposerInput(adminPage)).toContainText(newerDraft);
    await expect(sentMessage.getByRole("img", { name: IMAGE_NAME, exact: true })).toBeVisible();
  });

  test("retains rejected attachments inline and retries the same message without replacing a newer draft", async ({
    adminPage,
    workspaceActors,
  }) => {
    const conversationId = await createEchoConversation(adminPage, `Retry carrier ${shortId()}`);
    await attachFiles(adminPage, [testFilePath, testImagePath]);
    await expectAttachmentsUploaded(adminPage);

    const drafts = await getDraftAttachments(workspaceActors.admin.memberId, conversationId);
    expect(drafts).toHaveLength(2);
    const attachmentIds = drafts.map(({ id }) => id);
    const owner = { memberId: workspaceActors.admin.memberId, attachmentIds };
    const prompt = `Recover attachments ${shortId()}`;
    const newerDraft = `Do not replace this ${shortId()}`;
    const sentMessage = adminPage.locator("svelte=UserMessage").filter({ hasText: prompt });

    await setDraftAttachmentStatus({ ...owner, status: "Pending" });

    try {
      await sendAgentPrompt(adminPage, prompt);
      await agentComposerInput(adminPage).fill(newerDraft);
      await expect(sentMessage.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
      await expect(sentMessage.getByRole("img", { name: IMAGE_NAME, exact: true })).toBeVisible();
      await expect(sentMessage.getByText(TEXT_NAME, { exact: true })).toBeVisible();
      await expect(agentComposerInput(adminPage)).toContainText(newerDraft);
      expect(await getConversationAttachments(conversationId)).toEqual([]);
      await expect(awaitServerMutations(adminPage)).rejects.toThrow("Server mutation failed");
    } finally {
      await setDraftAttachmentStatus({ ...owner, status: "Uploaded" });
    }

    await adminPage.getByRole("link", { name: "Home", exact: true }).click();
    await expect(adminPage).toHaveURL(/\/$/);
    await openConversationFromSidebar(adminPage, conversationId);

    await expect(sentMessage.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
    await expect(sentMessage.getByRole("img", { name: IMAGE_NAME, exact: true })).toBeVisible();
    await expect(sentMessage.getByText(TEXT_NAME, { exact: true })).toBeVisible();
    await expect(agentComposerInput(adminPage)).toContainText(newerDraft);
    await expect(attachmentRail(adminPage)).toHaveCount(0);

    await sentMessage.getByRole("button", { name: "Retry", exact: true }).click();
    await awaitServerMutations(adminPage);
    await expect
      .poll(async () => (await getConversationAttachments(conversationId)).length)
      .toBe(2);

    const accepted = await getConversationAttachments(conversationId);
    expect(accepted.map(({ fileUploadId }) => fileUploadId).sort()).toEqual(
      [...attachmentIds].sort(),
    );
    expect(accepted.map(({ userMessageId }) => userMessageId)).toEqual(
      drafts.map(({ locationId }) => locationId),
    );
    expect(await getConversationMessageCounts(conversationId)).toEqual({ user: 2, assistant: 2 });
    await expect(agentComposerInput(adminPage)).toContainText(newerDraft);
    await expect(sentMessage).toHaveCount(1);
    await expect(sentMessage.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);
    await expect(sentMessage.getByRole("img", { name: IMAGE_NAME, exact: true })).toBeVisible();
  });

  test("attaching files shows them in the rail and removing one drops it", async ({
    adminPage,
    workspaceActors,
  }) => {
    await openAgentComposer(adminPage);

    const draftsBefore = await countDraftUploads(workspaceActors.admin.memberId);

    await attachFiles(adminPage, [testFilePath, testImagePath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(2);
    await expect(railText(adminPage, TEXT_NAME)).toBeVisible();
    await expect(railImage(adminPage, IMAGE_NAME)).toBeVisible();
    await expectAttachmentsUploaded(adminPage);

    await removeAttachment(adminPage, TEXT_NAME);

    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expect(railImage(adminPage, IMAGE_NAME)).toBeVisible();

    await removeAttachment(adminPage, IMAGE_NAME);

    await expect(attachmentRail(adminPage)).toHaveCount(0);
    await expect
      .poll(() => countDraftUploads(workspaceActors.admin.memberId), { timeout: 15_000 })
      .toBe(draftsBefore);
  });

  test("sending a message with attachments persists them on the user message and offers downloads", async ({
    adminPage,
  }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    await attachFiles(adminPage, [testFilePath, testImagePath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(2);
    await expectAttachmentsUploaded(adminPage);

    const prompt = `Attachment run ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(adminPage.locator("blockquote").getByText(prompt)).toBeVisible({
      timeout: 30_000,
    });

    const viewImage = adminPage.getByRole("button", { name: `View ${IMAGE_NAME}`, exact: true });
    const downloadFile = adminPage.getByRole("button", {
      name: `Download ${TEXT_NAME}`,
      exact: true,
    });

    await expect(viewImage).toBeVisible();
    await expect(downloadFile).toBeVisible();
    await awaitServerMutations(adminPage);

    const conversationId = conversationIdFromPage(adminPage);

    await expect
      .poll(
        async () => {
          const rows = await getConversationAttachments(conversationId);

          return rows.filter(
            (row) => row.userMessageId !== null && !row.objectUrl.startsWith(UNFINISHED_PREFIX),
          ).length;
        },
        { timeout: 30_000 },
      )
      .toBe(2);

    const rows = await getConversationAttachments(conversationId);

    expect(rows.map((row) => row.fileName)).toEqual([TEXT_NAME, IMAGE_NAME]);
    expect(rows.map((row) => row.mimeType)).toEqual(["text/plain", "image/png"]);
    expect(rows.map((row) => row.status)).toEqual(["Uploaded", "Uploaded"]);
    expect(rows.map((row) => row.position)).toEqual([0, 1]);

    await expect(downloadFile).toBeEnabled();

    const downloadPromise = adminPage.waitForEvent("download");
    await downloadFile.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(TEXT_NAME);

    await viewImage.click();

    const lightbox = adminPage.getByRole("dialog", { name: "Image viewer" });

    await expect(lightbox).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(lightbox).toBeHidden();
  });

  test("a sent PDF attachment renders as a document preview card", async ({ adminPage }) => {
    await adminPage.addInitScript(() => {
      Reflect.deleteProperty(Map.prototype, "getOrInsertComputed");
      Reflect.deleteProperty(WeakMap.prototype, "getOrInsertComputed");
    });
    await adminPage.route("**/asset/image/*/sample.pdf?*", (route) => route.abort());
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    await attachFiles(adminPage, [testPdfPath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    const prompt = `PDF preview ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const sentMessage = adminPage.locator("svelte=UserMessage").filter({ hasText: prompt });

    await expect(sentMessage).toBeVisible({ timeout: 30_000 });
    await expect(
      sentMessage.getByRole("button", { name: `Open ${PDF_NAME}`, exact: true }),
    ).toBeVisible();
    await expect(sentMessage.getByText(PDF_NAME, { exact: true })).toBeVisible();
    await expect(sentMessage.getByText(/· 2 pages$/)).toBeVisible();
    await awaitServerMutations(adminPage);
  });

  test("attachments survive a reload of the draft", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const prompt = `Draft carrier ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(adminPage.locator("blockquote").getByText(prompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await awaitServerMutations(adminPage);

    await attachFiles(adminPage, [testFilePath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    await adminPage.reload({ waitUntil: "load" });

    await expect(agentComposerInput(adminPage)).toBeVisible();
    await expect(railText(adminPage, TEXT_NAME)).toBeVisible({ timeout: 30_000 });
    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    await removeAttachment(adminPage, TEXT_NAME);

    await expect(attachmentRail(adminPage)).toHaveCount(0);
  });

  test("dropping a file on the composer attaches it", async ({ adminPage, browserName }) => {
    test.skip(browserName !== "chromium", "Synthetic DataTransfer drops are chromium only");

    await openAgentComposer(adminPage);

    await adminPage.getByRole("region", { name: "Message composer" }).evaluate((element) => {
      const dataTransfer = new DataTransfer();

      dataTransfer.items.add(new File(["hello"], "dropped.txt", { type: "text/plain" }));
      element.dispatchEvent(
        new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }),
      );
    });

    await expect(railText(adminPage, DROPPED_NAME)).toBeVisible();
    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    await removeAttachment(adminPage, DROPPED_NAME);

    await expect(attachmentRail(adminPage)).toHaveCount(0);
  });

  test("an attachment with no text queues instead of stopping a running turn", async ({
    adminPage,
  }) => {
    test.setTimeout(120_000);

    const conversationId = await startSlowTurn(adminPage);

    await attachFiles(adminPage, [testFilePath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectQueueUploadsSettled(adminPage);
    await expect(queueMessageButton(adminPage)).toBeVisible();
    await expect(stopGeneratingButton(adminPage)).toHaveCount(0);

    await queueMessageButton(adminPage).click();

    await expect(queuedMessages(adminPage)).toHaveCount(1);
    await awaitServerMutations(adminPage);
    await expect
      .poll(async () => (await getQueuedMessages(conversationId)).map(({ status }) => status), {
        timeout: 30_000,
      })
      .toEqual(["Pending"]);

    const stop = stopGeneratingButton(adminPage);

    await expect(stop).toBeVisible({ timeout: 30_000 });
    await stop.click();
  });

  test("attachments stay with the conversation they were added to", async ({ adminPage }) => {
    test.setTimeout(120_000);

    const homeConversationId = await createEchoConversation(adminPage, `Draft home ${shortId()}`);
    const otherConversationId = await createEchoConversation(
      adminPage,
      `Draft neighbour ${shortId()}`,
    );

    await openConversationFromSidebar(adminPage, homeConversationId);
    await attachFiles(adminPage, [testFilePath]);

    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    await openConversationFromSidebar(adminPage, otherConversationId);

    await expect(attachmentRail(adminPage)).toHaveCount(0, { timeout: 15_000 });

    await openConversationFromSidebar(adminPage, homeConversationId);

    await expect(railText(adminPage, TEXT_NAME)).toBeVisible({ timeout: 30_000 });
    await expect(attachmentTiles(adminPage)).toHaveCount(1);
    await expectAttachmentsUploaded(adminPage);

    await removeAttachment(adminPage, TEXT_NAME);

    await expect(attachmentRail(adminPage)).toHaveCount(0);
  });
});
