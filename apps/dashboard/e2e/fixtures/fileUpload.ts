import type { Locator, Page } from "@playwright/test";
import { resolve } from "node:path";

export const testImagePath = resolve("e2e/assets/gooseProfile.png");
export const testFilePath = resolve("e2e/assets/test-file.txt");
export const testPdfPath = resolve("e2e/assets/sample.pdf");
export const testCodePath = resolve("e2e/assets/sample.ts");
export const testAudioPath = resolve("e2e/assets/sample.mp3");
// macOS screenshot filename with U+202F (narrow no-break space) before "PM"
export const testNonAsciiImagePath = resolve(
  "e2e/assets/Screenshot 2026-05-01 at 3.07.57\u202FPM.png",
);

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
