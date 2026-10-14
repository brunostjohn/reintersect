import { expect } from "@playwright/test";
import { awaitServerMutations, createCircle, shortId, type TestCircle } from "$e2e/fixtures";
import {
  circleChatTest as base,
  chatComposer,
  chatMessageId,
  sendChatMessage,
  streamMessage,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import { circleChatShell } from "$e2e/fixtures/circleSurface";

const test = base.extend<{ conversationsOnlyCircle: TestCircle }>({
  conversationsOnlyCircle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

test.describe("Circle chat by default", () => {
  test("a chat circle opens the chat and a sent message joins the stream on the server", async ({
    adminPage,
    chatCircle,
  }) => {
    const text = `Morning all ${shortId()}`;

    await chatCircle.navigateTo({ page: adminPage });
    await expect(circleChatShell(adminPage, "chat")).toBeVisible();
    await expect(adminPage.locator("#team-wrapper")).toHaveCount(0);

    await sendChatMessage({ composer: chatComposer(adminPage), text });

    const message = streamMessage(adminPage, text);
    await expect(message).toBeVisible();

    const messageId = await chatMessageId(message);
    await awaitServerMutations(adminPage);
    expect(await getChatMessage(messageId)).toMatchObject({
      teamId: chatCircle.id,
      streamEntry: { kind: "message" },
    });
  });

  test("a conversations-only circle keeps the conversations page", async ({
    adminPage,
    conversationsOnlyCircle,
  }) => {
    await conversationsOnlyCircle.navigateTo({ page: adminPage });

    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await expect(adminPage.locator("[data-circle-chat-shell]")).toHaveCount(0);
  });
});
