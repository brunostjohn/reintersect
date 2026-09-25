import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  clickCustomEmojiPickerButton,
  createCircle,
  createPost,
  locateEmojiPicker,
  shortId,
  test,
  testImagePath,
} from "$e2e/fixtures";

const WORKSPACE_EMOJI_SETTINGS_URL = "/settings/workspace/emoji";

const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

const openReactionPicker = async (page: Page, text: string) => {
  const reply = locateReply(page, text);
  const addReactionButton = reply.getByRole("button", { name: "Add reaction", exact: true });

  await expect(async () => {
    await page.mouse.move(0, 0);
    await reply.hover();
    await addReactionButton.click({ trial: true, timeout: 1000 });
  }).toPass();
  await addReactionButton.click();
  await expect(locateEmojiPicker(page)).toBeVisible();
};

const addWorkspaceEmoji = async (page: Page, name: string) => {
  await page.goto(WORKSPACE_EMOJI_SETTINGS_URL, { waitUntil: "load" });
  await page.getByRole("button", { name: "Add emoji", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Add emoji" });
  await expect(dialog).toBeVisible();

  const fileChooserPromise = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Choose an image" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(testImagePath);

  const nameField = dialog.getByLabel("Name");
  await expect(nameField).toHaveValue("gooseprofile");
  await nameField.fill(name);

  await dialog.getByRole("button", { name: "Add emoji", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("listitem").filter({ hasText: `:${name}:` })).toBeVisible();
};

test.describe("Custom emoji", () => {
  test("a workspace emoji can be added, used, reacted with and removed", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const name = `goose-${shortId()}`;
    const shortcode = `:${name}:`;
    const replyText = `Custom emoji check ${shortId()}`;

    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });

    await test.step("add the emoji in workspace settings", async () => {
      await addWorkspaceEmoji(page, name);
    });

    await test.step("insert it from the composer suggestions", async () => {
      await post.navigateTo({ page });

      const composer = page.getByTestId("post-floating-composer");
      const editor = composer.getByRole("textbox");
      await editor.click();
      await editor.pressSequentially(`${replyText} :${name}`);

      const suggestion = page
        .getByLabel("Emoji suggestions")
        .getByRole("option", { name: new RegExp(shortcode) });
      await expect(suggestion).toBeVisible();
      await expect(suggestion).toContainText(workspaceActors.workspace.name);
      await suggestion.click();
      await expect(editor.getByRole("img", { name: shortcode })).toBeVisible();

      await composer.getByTestId("sendReplyButton").click();
      await expect(
        locateReply(page, replyText).getByRole("img", { name: shortcode }),
      ).toBeVisible();
    });

    await test.step("react with it from the picker", async () => {
      await openReactionPicker(page, replyText);

      const picker = locateEmojiPicker(page);
      await expect(picker.getByRole("button", { name: "Custom", exact: true })).toBeVisible();
      await expect(picker.getByText(workspaceActors.workspace.name).first()).toBeVisible();
      await clickCustomEmojiPickerButton(page, name);

      const chip = locateReply(page, replyText).getByRole("button", {
        name: new RegExp(`${shortcode}(?! custom emoji)`),
      });
      await expect(chip).toBeVisible();
      await expect(chip.getByRole("img", { name: shortcode })).toBeVisible();
      await awaitServerMutations(page);
    });

    await test.step("show its details on hover", async () => {
      await locateReply(page, replyText)
        .getByRole("button", { name: `${shortcode} custom emoji` })
        .first()
        .hover();

      const details = page.getByRole("dialog", { name: /emoji details/ });
      await expect(details).toBeVisible();
      await expect(details).toContainText(workspaceActors.workspace.name);
    });

    await test.step("remove it and keep existing uses", async () => {
      await page.goto(WORKSPACE_EMOJI_SETTINGS_URL, { waitUntil: "load" });

      const row = page.getByRole("listitem").filter({ hasText: shortcode });
      await row.getByRole("button", { name: `Options for ${shortcode}` }).click();
      await page.getByRole("menuitem", { name: "Remove" }).click();

      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toContainText(`Remove ${shortcode}?`);
      await confirm.getByRole("button", { name: "Remove emoji" }).click();
      await expect(row).toBeHidden();
      await awaitServerMutations(page);

      await post.navigateTo({ page });
      await expect(
        locateReply(page, replyText).getByRole("img", { name: shortcode }).first(),
      ).toBeVisible();

      await openReactionPicker(page, replyText);
      const picker = locateEmojiPicker(page);
      await picker.getByPlaceholder("Search for an emoji...").fill(name);
      await expect(picker.getByRole("button", { name: shortcode, exact: true })).toHaveCount(0);
    });

    await post.deletePost();
    await circle.deleteCircle();
  });
});
