import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  chooseMenuItem,
  clickMessageToolbarButton,
  composerReplyChip,
  composerTextbox,
  messageReplyJump,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import { circleChatShell } from "$e2e/fixtures/circleSurface";

test.describe("Circle chat sending", () => {
  test("a sent message lands in the stream and survives a reload", async ({
    adminPage,
    chatCircle,
  }) => {
    const text = `Shipping the pricing page on Friday ${shortId()}`;
    const composer = chatComposer(adminPage);

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await sendChatMessage({ composer, text });

    const message = streamMessage(adminPage, text);
    await expect(message).toBeVisible();
    await expect(composerTextbox(composer)).toHaveText("");

    const messageId = await chatMessageId(message);
    await awaitServerMutations(adminPage);
    expect(await getChatMessage(messageId)).toMatchObject({
      teamId: chatCircle.id,
      streamEntry: { kind: "message" },
    });

    await adminPage.reload({ waitUntil: "load" });
    await expect(circleChatShell(adminPage, "chat")).toBeVisible({ timeout: 30_000 });
    await expect(streamMessage(adminPage, text)).toBeVisible({ timeout: 30_000 });
  });

  test("an inline reply shows the message it answers", async ({ adminPage, chatCircle }) => {
    const question = `Can we lock the launch date ${shortId()}`;
    const answer = `Thursday works for design ${shortId()}`;
    const composer = chatComposer(adminPage);

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await sendChatMessage({ composer, text: question });

    const questionRow = streamMessage(adminPage, question);
    await expect(questionRow).toBeVisible();
    const questionId = await chatMessageId(questionRow);
    await awaitServerMutations(adminPage);
    expect(await getChatMessage(questionId)).toMatchObject({
      teamId: chatCircle.id,
      streamEntry: { kind: "message" },
    });

    await clickMessageToolbarButton({ message: questionRow, name: "More options" });
    await chooseMenuItem({ page: adminPage, name: "Reply" });
    await expect(composerReplyChip(composer)).toBeVisible();

    await sendChatMessage({ composer, text: answer });

    const answerRow = streamMessage(adminPage, answer);
    await expect(answerRow).toBeVisible();
    await expect(messageReplyJump(answerRow, questionId)).toBeVisible();
    await expect(composerReplyChip(composer)).toHaveCount(0);

    const answerId = await chatMessageId(answerRow);
    await awaitServerMutations(adminPage);
    expect(await getChatMessage(answerId)).toMatchObject({
      teamId: chatCircle.id,
      replyToMessageId: questionId,
    });
  });
});
