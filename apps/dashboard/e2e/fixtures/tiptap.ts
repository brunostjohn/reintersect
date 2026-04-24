import { expect, type Locator } from "@playwright/test";

interface FillEditorOptions {
  locator: Locator;
  text: string;
  validate?: boolean;
}

export const fillEditor = async ({ locator, text, validate = true }: FillEditorOptions) => {
  const editor = locator.locator("[contenteditable]");
  await expect(editor).toBeVisible();
  await expect(editor).toBeEditable();
  await editor.click();
  await editor.pressSequentially(text);

  if (validate) {
    await expect(editor).toContainText(text);
  }
};
