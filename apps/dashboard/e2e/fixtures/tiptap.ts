import { expect, type Locator } from "@playwright/test";

export const fillEditor = async ({
  locator,
  text,
  validate = true,
}: {
  locator: Locator;
  text: string;
  validate?: boolean;
}) => {
  const editor = locator.locator("[contenteditable]");
  await expect(editor).toBeVisible();
  await expect(editor).toBeEditable();
  await editor.click();
  await editor.pressSequentially(text);

  if (validate) {
    await expect(editor).toContainText(text);
  }
};
