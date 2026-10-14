import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  chatMessageId,
  openConversationPane,
  paneComposer,
  paneMessage,
  sendChatMessage,
  streamMessageIn,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { createChatConversation, getChatMessage } from "$e2e/fixtures/circleChatSeed";

test.describe("Circle chat conversation pane", () => {
  test("a pane reply shows in the pane and in the chat, filed to that conversation", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const text = `I’ll take the release notes ${shortId()}`;

    const pane = await openConversationPane({ page: adminPage, conversation });
    await sendChatMessage({ composer: paneComposer(pane), text });

    await expect(paneMessage(pane, text)).toBeVisible();

    const streamed = streamMessageIn({
      page: adminPage,
      conversationId: conversation.id,
      text,
    });
    await expect(streamed).toBeVisible();

    const messageId = await chatMessageId(streamed);
    await awaitServerMutations(adminPage);
    expect(await getChatMessage(messageId)).toMatchObject({
      teamId: chatCircle.id,
      postId: conversation.id,
      filing: "explicit",
      streamEntry: { kind: "message" },
    });
  });
});
