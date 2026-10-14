import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  conversationWith,
  createCircle,
  dmComposer,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";
import {
  circleChatTest as base,
  chatComposer,
  composerTextbox,
  openCircleChat,
  openConversationPane,
  paneComposer,
} from "$e2e/fixtures/circleChat";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { createConnectionThroughUi, installSlackPeer } from "$e2e/fixtures/connect";

const REINTERSECT = '[data-mention-type="reintersect"]';
const AVAILABILITY = "data-reintersect-mention";
const MENTION_QUERY = "@rein";
const COMPOSER_TIMEOUT_MS = 30_000;
const SLACK_CONNECT_TIMEOUT_MS = 180_000;

const test = base.extend<{ slackCircle: TestCircle }>({
  slackCircle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      external: true,
      name: `Slack chat ${shortId()}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

const mentionSuggestions = (page: Page) => page.getByLabel("Mention suggestions", { exact: true });

const dmChatComposer = (page: Page) =>
  page.locator("[data-chat-composer]").filter({ has: dmComposer(page) });

const typeMentionQuery = async (composer: Locator) => {
  const textbox = composerTextbox(composer);

  await expect(textbox).toBeEditable({ timeout: COMPOSER_TIMEOUT_MS });
  await textbox.click();
  await textbox.pressSequentially(MENTION_QUERY);
};

interface ExpectReintersectFirstOptions {
  page: Page;
  composer: Locator;
}

const expectReintersectOfferedFirst = async ({ page, composer }: ExpectReintersectFirstOptions) => {
  const suggestions = mentionSuggestions(page);
  const first = suggestions.getByRole("option").first();

  await expect(composer).toHaveAttribute(AVAILABILITY, "available", {
    timeout: COMPOSER_TIMEOUT_MS,
  });
  await typeMentionQuery(composer);
  await expect(first).toHaveAttribute("data-mention-type", "reintersect");
  await expect(first).toContainText("Reintersect");
  await expect(suggestions.locator('[aria-selected="true"]')).toHaveAttribute(
    "data-mention-type",
    "reintersect",
  );

  await page.keyboard.press("Enter");
  await expect(suggestions).toBeHidden();

  const chip = composerTextbox(composer).locator(`[data-type="mention"]${REINTERSECT}`);
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText("Reintersect");
};

test.describe("Mentioning Reintersect from a composer", () => {
  test("the circle chat composer offers Reintersect first and inserts its chip", async ({
    adminPage,
    chatCircle,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle });

    await expectReintersectOfferedFirst({ page: adminPage, composer: chatComposer(adminPage) });
  });

  test("a conversation pane composer offers Reintersect first and inserts its chip", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const pane = await openConversationPane({ page: adminPage, conversation });

    await expectReintersectOfferedFirst({ page: adminPage, composer: paneComposer(pane) });
  });

  test("a direct message composer offers Reintersect first and inserts its chip", async ({
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    await expectReintersectOfferedFirst({ page: adminPage, composer: dmChatComposer(adminPage) });
  });

  test("the chat composer of a circle connected to Slack doesn't offer Reintersect", async ({
    adminPage,
    request,
    slackCircle,
  }) => {
    test.setTimeout(SLACK_CONNECT_TIMEOUT_MS);

    const { inviteToken } = await createConnectionThroughUi({
      page: adminPage,
      slug: slackCircle.slug,
    });
    await installSlackPeer({ request, inviteToken });

    await openCircleChat({ page: adminPage, circle: slackCircle });

    const composer = chatComposer(adminPage);
    const suggestions = mentionSuggestions(adminPage);

    await expect(composer).toHaveAttribute(AVAILABILITY, "unavailable", {
      timeout: COMPOSER_TIMEOUT_MS,
    });
    await typeMentionQuery(composer);
    await expect(suggestions).toBeVisible();
    await expect(suggestions.getByTestId("mention-suggestion-list")).toHaveAttribute(
      "aria-busy",
      "false",
    );
    await expect(suggestions.locator(REINTERSECT)).toHaveCount(0);
  });
});
