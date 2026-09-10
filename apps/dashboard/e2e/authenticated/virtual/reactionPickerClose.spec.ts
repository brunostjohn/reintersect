import { expect } from "@playwright/test";
import { awaitServerMutations, clickEmojiPickerButton } from "$e2e/fixtures";
import { LOADTEST_THREAD_URL, settleSurface, test } from "$e2e/fixtures/virtualLists";

const REACTION_EMOJI = "😂";

test("reaction picker keeps its position while closing", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(virtualPage, 1);

  const reply = virtualPage.locator('[id^="reply-"]').first();
  await expect(reply).toBeVisible();
  await reply.hover();

  const addReactionButton = reply.getByRole("button", { name: "Add reaction", exact: true });
  await expect(addReactionButton).toBeVisible();
  await addReactionButton.click();

  const picker = virtualPage
    .locator("[data-bits-floating-content-wrapper]")
    .filter({ has: virtualPage.locator("svelte=EmojiPicker") })
    .first();
  await expect(picker).toBeVisible();

  const openPosition = await picker.boundingBox();
  expect(openPosition).not.toBeNull();

  const closingAnimation = await virtualPage.addStyleTag({
    content: '[data-popover-content][data-state="closed"] { animation-duration: 3s !important; }',
  });

  await clickEmojiPickerButton(virtualPage, REACTION_EMOJI);

  const closingPicker = virtualPage.locator('[data-popover-content][data-state="closed"]');
  await expect(closingPicker).toHaveCount(1);
  await expect(addReactionButton).toHaveAttribute("aria-expanded", "false");

  const closingPosition = await picker.boundingBox();
  expect(closingPosition).not.toBeNull();
  expect(closingPosition?.x).toBeCloseTo(openPosition?.x ?? 0, 0);
  expect(closingPosition?.y).toBeCloseTo(openPosition?.y ?? 0, 0);

  await closingAnimation.evaluate((element) => element.parentNode?.removeChild(element));
  await expect(closingPicker).toHaveCount(0);
  await awaitServerMutations(virtualPage);

  const reactionChip = reply.getByRole("button", { name: new RegExp(REACTION_EMOJI) }).first();
  await expect(reactionChip).toBeVisible();
  await reactionChip.click();
  await expect(reactionChip).toBeHidden();
  await awaitServerMutations(virtualPage);
});
