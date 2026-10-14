import { expect } from "@playwright/test";
import { createPost } from "$e2e/fixtures";
import {
  EFFECT_TITLE,
  EFFECT_URL,
  linkTo,
  openConversationComposer,
  pasteIntoComposer,
  pasteMenuRow,
  pasteUrl,
  referenceBlocks,
  referenceChips,
  referencePasteMenu,
  referenceTest,
  seedWebRecord,
  stubWebResolve,
  UNDO,
  webDetails,
} from "$e2e/support/references";

const test = referenceTest;

test.describe("pasting a link into a conversation", () => {
  test("opens the menu with the chip row active", async ({ adminPage, circle }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);

    const menu = referencePasteMenu(adminPage);
    await expect(menu.getByRole("menuitem")).toHaveCount(3);
    await expect(pasteMenuRow(adminPage, "chip")).toHaveAttribute("data-highlighted", "");
    await expect(pasteMenuRow(adminPage, "chip")).toContainText("Paste as chip");
    await expect(linkTo(textbox, EFFECT_URL)).toBeVisible();
  });

  test("Escape keeps the plain link", async ({ adminPage, circle }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("Escape");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    await expect(linkTo(textbox, EFFECT_URL)).toBeVisible();
    await expect(referenceChips(textbox)).toHaveCount(0);
  });

  test("Enter lands a chip that shows the stored title", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const details = webDetails({ url: EFFECT_URL, title: EFFECT_TITLE });
    await stubWebResolve(adminPage, [details]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("Enter");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    const chip = referenceChips(textbox);
    await expect(chip).toHaveCount(1);

    const seeded = await seedWebRecord({
      organizationId: workspaceActors.workspace.id,
      url: EFFECT_URL,
      title: EFFECT_TITLE,
    });

    try {
      await expect(chip).toContainText(EFFECT_TITLE, { timeout: 30_000 });
    } finally {
      await seeded.cleanup();
    }
  });

  test("ArrowDown then Enter lands a block", async ({ adminPage, circle }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("ArrowDown");
    await expect(pasteMenuRow(adminPage, "block")).toHaveAttribute("data-highlighted", "");
    await adminPage.keyboard.press("Enter");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    await expect(referenceBlocks(textbox)).toHaveCount(1);
    await expect(referenceChips(textbox)).toHaveCount(0);
  });

  test("clicking Paste as link keeps the link", async ({ adminPage, circle }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await pasteMenuRow(adminPage, "link").click();

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    await expect(linkTo(textbox, EFFECT_URL)).toBeVisible();
    await expect(referenceChips(textbox)).toHaveCount(0);
    await expect(referenceBlocks(textbox)).toHaveCount(0);
  });

  test("typing right after the paste lands the chip and types on after it", async ({
    adminPage,
    circle,
  }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.type("x");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    const chip = referenceChips(textbox);
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveAttribute("data-url", EFFECT_URL);
    await expect(linkTo(textbox, EFFECT_URL)).toHaveCount(0);
    await expect(textbox).toHaveText(/x$/u);
  });

  test("one undo after a chip brings the plain link back", async ({ adminPage, circle }) => {
    await stubWebResolve(adminPage, [webDetails({ url: EFFECT_URL, title: EFFECT_TITLE })]);
    const textbox = await openConversationComposer(adminPage, circle);

    await pasteIntoComposer(textbox, EFFECT_URL);
    await adminPage.keyboard.press("Enter");
    await expect(referenceChips(textbox)).toHaveCount(1);

    await adminPage.keyboard.press(UNDO);

    await expect(referenceChips(textbox)).toHaveCount(0);
    await expect(linkTo(textbox, EFFECT_URL)).toBeVisible();
  });

  test("a person link becomes a mention without the menu", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const textbox = await openConversationComposer(adminPage, circle);
    const personUrl = new URL(
      `/people/${workspaceActors.user.memberId}`,
      adminPage.url(),
    ).toString();

    await pasteUrl(textbox, personUrl);

    const mention = textbox.locator('[data-type="mention"]');
    await expect(mention).toBeVisible();
    await expect(mention).toContainText(workspaceActors.user.firstName);
    await expect(referencePasteMenu(adminPage)).toHaveCount(0);
  });

  test("a conversation link lands a chip named after the conversation", async ({
    adminPage,
    circle,
    workspaceActors,
  }) => {
    const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
    const textbox = await openConversationComposer(adminPage, circle);
    const conversationUrl = new URL(post.url, adminPage.url()).toString();

    await pasteIntoComposer(textbox, conversationUrl);
    await adminPage.keyboard.press("Enter");

    await expect(referencePasteMenu(adminPage)).toBeHidden();
    const chip = referenceChips(textbox);
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveAttribute("data-provider", "reintersect");
    await expect(chip).toContainText(post.title, { timeout: 30_000 });
  });
});
