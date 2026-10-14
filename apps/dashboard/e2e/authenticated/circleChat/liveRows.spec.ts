import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { clickEmojiPickerButton, shortId, type TestCircle } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  chooseMenuItem,
  clickMessageToolbarButton,
  messageEditedMarker,
  openChatMessageMenu,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageById,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";

const THUMBS_UP = "👍";

interface OpenChatForBothOptions {
  adminPage: Page;
  userPage: Page;
  circle: TestCircle;
}

const openChatForBoth = async ({ adminPage, userPage, circle }: OpenChatForBothOptions) => {
  await openCircleChat({ page: userPage, circle });
  await openCircleChat({ page: adminPage, circle });
};

interface SendSeenByOptions {
  from: Page;
  to: Page;
  text: string;
}

const sendSeenBy = async ({ from, to, text }: SendSeenByOptions) => {
  await sendChatMessage({ composer: chatComposer(from), text });

  const sent = streamMessage(from, text);
  await expect(sent).toBeVisible();

  const messageId = await chatMessageId(sent);
  await expect(streamMessageById(to, messageId)).toContainText(text);

  return messageId;
};

const reactionChip = (message: Locator, emoji: string) =>
  message.getByRole("button", { name: new RegExp(`${emoji} reaction`) });

test.describe("Circle chat rows between two people", () => {
  test("an edit shows on the other person's row with the edited mark, without a reload", async ({
    adminPage,
    userPage,
    chatCircle,
  }) => {
    const original = `Shipping the pricing page on Friday ${shortId()}`;
    const edited = `Shipping the pricing page on Monday ${shortId()}`;

    await openChatForBoth({ adminPage, userPage, circle: chatCircle });
    const messageId = await sendSeenBy({ from: adminPage, to: userPage, text: original });

    const own = streamMessageById(adminPage, messageId);
    await openChatMessageMenu({ page: adminPage, message: own, text: original });
    await chooseMenuItem({ page: adminPage, name: "Edit" });

    const editor = own.getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.click();
    await expect(editor).toBeFocused();
    await editor.press("ControlOrMeta+a");
    await editor.press("Backspace");
    await editor.pressSequentially(edited);
    await expect(editor).toContainText(edited);
    await editor.press("Enter");

    await expect(editor).toHaveCount(0);
    await expect(own).toContainText(edited);
    await expect(messageEditedMarker(own)).toBeVisible();

    const theirs = streamMessageById(userPage, messageId);
    await expect(theirs).toContainText(edited);
    await expect(theirs).not.toContainText(original);
    await expect(messageEditedMarker(theirs)).toBeVisible();
  });

  test("a reaction the other person toggles changes the count, without a reload", async ({
    adminPage,
    userPage,
    chatCircle,
  }) => {
    const text = `Draft pricing tiers are in the doc ${shortId()}`;

    await openChatForBoth({ adminPage, userPage, circle: chatCircle });
    const messageId = await sendSeenBy({ from: adminPage, to: userPage, text });

    const theirs = streamMessageById(userPage, messageId);
    const theirChip = reactionChip(theirs, THUMBS_UP);
    const ownChip = reactionChip(streamMessageById(adminPage, messageId), THUMBS_UP);

    await clickMessageToolbarButton({ message: theirs, name: "Add reaction" });
    await clickEmojiPickerButton(userPage, THUMBS_UP);
    await expect(theirChip).toHaveAttribute("aria-pressed", "true");

    await expect(ownChip).toHaveAccessibleName(/1 person has reacted/);
    await expect(ownChip).toHaveAttribute("aria-pressed", "false");

    await ownChip.click();
    await expect(ownChip).toHaveAttribute("aria-pressed", "true");
    await expect(theirChip).toHaveAccessibleName(/2 people have reacted/);

    await theirChip.click();
    await expect(theirChip).toHaveAttribute("aria-pressed", "false");
    await expect(ownChip).toHaveAccessibleName(/1 person has reacted/);
    await expect(ownChip).toHaveAttribute("aria-pressed", "true");
  });

  test("a message its author deletes disappears for the other person, without a reload", async ({
    adminPage,
    userPage,
    chatCircle,
  }) => {
    const text = `Ignore that, wrong circle ${shortId()}`;

    await openChatForBoth({ adminPage, userPage, circle: chatCircle });
    const messageId = await sendSeenBy({ from: userPage, to: adminPage, text });

    await openChatMessageMenu({
      page: userPage,
      message: streamMessageById(userPage, messageId),
      text,
    });
    await chooseMenuItem({ page: userPage, name: "Delete" });

    const dialog = userPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(streamMessageById(userPage, messageId)).toHaveCount(0);
    await expect(streamMessageById(adminPage, messageId)).toHaveCount(0);
  });
});
