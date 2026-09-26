import { expect, type Page } from "@playwright/test";
import { awaitServerMutations, createPost } from "$e2e/fixtures";
import {
  EFFECT_TITLE,
  EFFECT_URL,
  pasteIntoComposer,
  referenceBlocks,
  referenceChips,
  referencePasteMenu,
  referenceTest,
  stubWebResolve,
  webDetails,
} from "$e2e/support/references";

const test = referenceTest;

const openReplyComposer = async (page: Page) => {
  const composer = page.getByTestId("post-floating-composer");
  const textbox = composer.getByRole("textbox");
  await expect(textbox).toBeVisible();
  await textbox.click();

  return { composer, textbox };
};

test.describe("pasting a link into a reply", () => {
  test("Enter with the menu open picks a display and never sends", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    await post.navigateTo({ page: adminPage });
    const { textbox } = await openReplyComposer(adminPage);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("Enter");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    await expect(referenceChips(textbox)).toHaveCount(1);
    await expect(adminPage.locator('[id^="reply-"]')).toHaveCount(0);
  });

  test("a block survives sending and renders in the published reply", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    await post.navigateTo({ page: adminPage });
    const { composer, textbox } = await openReplyComposer(adminPage);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("ArrowDown");
    await adminPage.keyboard.press("Enter");
    await expect(referenceBlocks(textbox)).toHaveCount(1);

    const send = composer.getByTestId("sendReplyButton");
    await expect(send).toBeEnabled();
    await send.click();

    const block = referenceBlocks(adminPage.locator('[id^="reply-"]')).first();
    await expect(block).toBeVisible();
    await awaitServerMutations(adminPage);
    await adminPage.reload({ waitUntil: "load" });
    await expect(referenceBlocks(adminPage.locator('[id^="reply-"]')).first()).toBeVisible({
      timeout: 30_000,
    });
  });
});
