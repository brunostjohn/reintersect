import type { Locator, Page } from "@playwright/test";
import { resolve } from "node:path";

export const testImagePath = resolve("e2e/assets/gooseProfile.png");
export const testFilePath = resolve("e2e/assets/test-file.txt");

interface AttachFileOptions {
  page: Page;
  filePath: string;
  attachButton: Locator;
}

export const attachFile = async ({ page, filePath, attachButton }: AttachFileOptions) => {
  const fileChooserPromise = page.waitForEvent("filechooser");
  await attachButton.click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(filePath);
};
