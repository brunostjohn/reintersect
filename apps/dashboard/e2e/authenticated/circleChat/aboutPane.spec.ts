import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  circleChatViewUrl,
  openCircleChat,
  paneOf,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { aboutMembers, aboutPanel, aboutToggle, viewUrl } from "$e2e/fixtures/circleChatPaneViews";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { conversationRow } from "$e2e/fixtures/circleChatViews";

test.describe("Circle About pane", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the header button opens About with the circle's members and closes it again", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const path = circleChatViewUrl(chatCircle, "conversations");
    const toggle = aboutToggle(adminPage, chatCircle.name);
    const panel = aboutPanel(adminPage, chatCircle);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();

    await expect(adminPage).toHaveURL(viewUrl({ path, about: true }));
    await expect(panel).toHaveAttribute("data-circle-about-state", "ready");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    const members = aboutMembers(panel);
    for (const name of [workspaceActors.admin.name, workspaceActors.user.name]) {
      await expect(members.getByText(name, { exact: true })).toBeVisible();
    }

    await toggle.click();

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(panel).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("Esc closes About and the mobile drawer has a close button", async ({
    adminPage,
    chatCircle,
  }) => {
    const path = circleChatViewUrl(chatCircle, "conversations");
    const toggle = aboutToggle(adminPage, chatCircle.name);
    const panel = aboutPanel(adminPage, chatCircle);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });

    await toggle.click();
    await expect(panel).toBeVisible();
    await adminPage.keyboard.press("Escape");

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(panel).toHaveCount(0);

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await toggle.click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Close About", exact: true }).click();

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(panel).toHaveCount(0);
  });

  test("opening a conversation while About is open replaces About in the pane", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const path = circleChatViewUrl(chatCircle, "conversations");
    const toggle = aboutToggle(adminPage, chatCircle.name);
    const panel = aboutPanel(adminPage, chatCircle);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await toggle.click();
    await expect(panel).toBeVisible();

    await conversationRow(adminPage, conversation.id)
      .getByRole("link", { name: conversation.title })
      .click();

    await expect(adminPage).toHaveURL(viewUrl({ path, pane: conversation.id }));
    await expect(paneOf(adminPage, conversation)).toBeVisible();
    await expect(panel).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("opening About while a conversation is open replaces the conversation in the pane", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    const path = circleChatViewUrl(chatCircle, "conversations");
    const toggle = aboutToggle(adminPage, chatCircle.name);
    const pane = paneOf(adminPage, conversation);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await conversationRow(adminPage, conversation.id)
      .getByRole("link", { name: conversation.title })
      .click();
    await expect(pane).toBeVisible();

    await toggle.click();

    await expect(adminPage).toHaveURL(viewUrl({ path, about: true }));
    await expect(aboutPanel(adminPage, chatCircle)).toBeVisible();
    await expect(pane).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
