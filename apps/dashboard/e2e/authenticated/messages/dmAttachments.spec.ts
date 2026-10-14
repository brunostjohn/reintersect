import { basename } from "node:path";
import { expect } from "@playwright/test";
import { dmMessage, dmMessageById, dmMessageId, shortId, testFilePath } from "$e2e/fixtures";
import {
  composerAttachments,
  composerFileInput,
  messageAttachments,
  sendChatMessage,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { dmChatComposer, openDm } from "$e2e/fixtures/dmParity";

const FILE_NAME = basename(testFilePath);

test.describe("Direct message attachments", () => {
  test("a file sent from the composer shows in the message's tray for both people", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const text = `Here are the venue notes ${shortId()}`;

    await openDm({ page: testUserPage, partnerId: admin });
    await openDm({ page: adminPage, partnerId: partner });

    const composer = dmChatComposer(adminPage, partner);

    await composerFileInput(composer).setInputFiles(testFilePath);
    await expect(composerAttachments(composer)).toHaveCount(1);

    await sendChatMessage({ composer, text });

    const sent = dmMessage(adminPage, text);
    await expect(sent).toBeVisible();
    await expect(messageAttachments(sent).getByText(FILE_NAME, { exact: true })).toBeVisible();
    await expect(composerAttachments(composer)).toHaveCount(0);

    const received = dmMessageById(testUserPage, await dmMessageId(sent));
    await expect(received).toContainText(text);
    await expect(
      messageAttachments(received).getByRole("button", { name: `Read ${FILE_NAME}`, exact: true }),
    ).toBeVisible();
  });
});
