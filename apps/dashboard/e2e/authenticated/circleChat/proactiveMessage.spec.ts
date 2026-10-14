import type { ProactiveFeedback } from "@reintersect/database/generatedClient";
import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import { circleChatTest as base, openCircleChat } from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { createProactiveMessage, proactiveAnnotation } from "$e2e/fixtures/circleChatStructuring";

interface SeededProactive {
  getState: () => Promise<{ dismissedAt: Date | null; feedback: ProactiveFeedback | null }>;
  messageId: string;
  text: string;
}

const test = base.extend<{ proactive: SeededProactive }>({
  proactive: async ({ chatCircle, workspaceActors }, use) => {
    const topic = shortId();
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Beta launch ${topic}`,
    });
    const text = `This sounded agreed a while ago and nobody has made it a decision yet ${topic}`;

    await createChatMessages({
      circle: chatCircle,
      messages: [
        {
          authorMemberId: workspaceActors.user.memberId,
          conversation,
          text: `We should ship the beta ${topic} on Friday`,
        },
      ],
    });
    const seeded = await createProactiveMessage({ circle: chatCircle, conversation, text });

    await use({ getState: seeded.getState, messageId: seeded.messageId, text });
  },
});

test.describe("Reintersect's proactive messages in the chat", () => {
  test("Useful keeps the message and marks it useful", async ({
    adminPage,
    chatCircle,
    proactive,
  }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openCircleChat({ page: adminPage, circle: chatCircle });

    const annotation = proactiveAnnotation(adminPage, proactive.messageId);
    await expect(annotation).toBeVisible({ timeout: 30_000 });
    await expect(annotation.locator('[data-proactive="stuck"]')).toContainText(proactive.text);

    const feedback = annotation.getByRole("group", { name: "Was this useful?", exact: true });
    await feedback.getByRole("button", { name: "Useful", exact: true }).click();

    await expect(annotation.locator('[data-proactive-feedback="helpful"]')).toBeVisible();
    await expect(feedback.getByRole("button", { name: "Useful", exact: true })).toHaveCount(0);
    await expect(feedback.getByRole("button", { name: "Dismiss", exact: true })).toBeVisible();
    await expect(annotation).toContainText(proactive.text);

    await awaitServerMutations(adminPage);
    expect(await proactive.getState()).toEqual({ dismissedAt: null, feedback: "helpful" });
  });

  test("Not useful folds the message to a line that opens it again", async ({
    adminPage,
    chatCircle,
    proactive,
  }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openCircleChat({ page: adminPage, circle: chatCircle });

    const annotation = proactiveAnnotation(adminPage, proactive.messageId);
    await expect(annotation).toBeVisible({ timeout: 30_000 });

    await annotation
      .getByRole("group", { name: "Was this useful?", exact: true })
      .getByRole("button", { name: "Not useful", exact: true })
      .click();

    const fold = annotation.getByRole("button", {
      name: "Show what Reintersect said",
      exact: true,
    });
    await expect(fold).toBeVisible();
    await expect(annotation.getByRole("group", { name: "Was this useful?" })).toHaveCount(0);

    await awaitServerMutations(adminPage);
    expect(await proactive.getState()).toMatchObject({ feedback: "unhelpful" });
    expect((await proactive.getState()).dismissedAt).not.toBeNull();

    await fold.click();
    await expect(fold).toHaveCount(0);
    await expect(annotation.locator('[data-proactive="stuck"]')).toContainText(proactive.text);
  });
});
