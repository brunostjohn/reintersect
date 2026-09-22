import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CodingToolDependencies, CodingToolFailure } from "./common";
import { CaptureScreenshotParameters, CaptureScreenshotResult } from "./screenshotSchemas";

export const CaptureScreenshot = Tool.make("CaptureScreenshot", {
  dependencies: CodingToolDependencies,
  parameters: CaptureScreenshotParameters,
  description:
    "Open a page in the sandbox's headless Chromium, optionally perform steps, capture PNG screenshots, publish them as attachments, and return their attachment ids. Use previewId with a local path to capture a running preview over loopback (never through the public preview URL), or url for any page. Show the returned files with FileDownload or FileGallery.",
  success: CaptureScreenshotResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Capture screenshot")
  .annotate(InvocationStatus, {
    invoking: "Capturing a screenshot",
    invoked: "Captured a screenshot",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);
