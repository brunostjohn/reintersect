import { expect, type Locator } from "@playwright/test";
import {
  EFFECT_TITLE,
  EFFECT_URL,
  linkTo,
  openConversationComposer,
  pasteIntoComposer,
  referenceBlocks,
  referenceChips,
  referencePasteMenu,
  referenceTest,
  seedWebRecord,
  stubWebResolve,
  UNDO,
} from "$e2e/support/references";

const test = referenceTest.extend<{ resolvedReference: undefined }>({
  resolvedReference: [
    async ({ adminPage, workspaceActors }, use) => {
      const seeded = await seedWebRecord({
        organizationId: workspaceActors.workspace.id,
        url: EFFECT_URL,
        title: EFFECT_TITLE,
      });

      try {
        await stubWebResolve(adminPage, [seeded.details]);
        await use(undefined);
      } finally {
        await seeded.cleanup();
      }
    },
    { auto: true },
  ],
});

const pasteAs = async (textbox: Locator, display: "chip" | "block") => {
  const page = textbox.page();

  await pasteIntoComposer(textbox, EFFECT_URL);
  if (display === "block") await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(referencePasteMenu(page)).toBeHidden();
};

const chooseBlockOption = async (textbox: Locator, option: "Show as chip" | "Show as link") => {
  const page = textbox.page();

  await referenceBlocks(textbox).getByRole("button", { name: "Block options" }).click();
  await page.getByRole("menuitem", { name: option }).click();
};

const undo = async (textbox: Locator) => {
  await textbox.focus();
  await textbox.page().keyboard.press(UNDO);
};

test.describe("switching how a pasted link shows", () => {
  test("a chip becomes a block from its popover and one undo restores it", async ({
    adminPage,
    circle,
  }) => {
    const textbox = await openConversationComposer(adminPage, circle);
    await pasteAs(textbox, "chip");

    const chip = referenceChips(textbox);
    await expect(chip).toHaveCount(1);
    await chip.click();

    const popover = adminPage.getByRole("dialog", { name: /details$/ });
    await expect(popover).toBeVisible();
    await popover.getByRole("button", { name: "Show as block", exact: true }).click();

    await expect(referenceBlocks(textbox)).toHaveCount(1);
    await expect(referenceChips(textbox)).toHaveCount(0);

    await undo(textbox);

    await expect(referenceChips(textbox)).toHaveCount(1);
    await expect(referenceBlocks(textbox)).toHaveCount(0);
  });

  test("a block becomes a chip from its options menu and one undo restores it", async ({
    adminPage,
    circle,
  }) => {
    const textbox = await openConversationComposer(adminPage, circle);
    await pasteAs(textbox, "block");
    await expect(referenceBlocks(textbox)).toHaveCount(1);

    await chooseBlockOption(textbox, "Show as chip");

    await expect(referenceChips(textbox)).toHaveCount(1);
    await expect(referenceBlocks(textbox)).toHaveCount(0);

    await undo(textbox);

    await expect(referenceBlocks(textbox)).toHaveCount(1);
    await expect(referenceChips(textbox)).toHaveCount(0);
  });

  test("a block becomes a plain link and one undo restores it", async ({ adminPage, circle }) => {
    const textbox = await openConversationComposer(adminPage, circle);
    await pasteAs(textbox, "block");
    await expect(referenceBlocks(textbox)).toHaveCount(1);

    await chooseBlockOption(textbox, "Show as link");

    await expect(referenceBlocks(textbox)).toHaveCount(0);
    await expect(linkTo(textbox, EFFECT_URL)).toBeVisible();

    await undo(textbox);

    await expect(referenceBlocks(textbox)).toHaveCount(1);
  });
});
