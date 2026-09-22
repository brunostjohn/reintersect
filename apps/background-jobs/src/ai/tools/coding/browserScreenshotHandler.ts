import type { Tool } from "@effect/ai";
import type { BrowserScreenshot } from "./tools";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { sandboxFileModelOutput } from "#ai/sandboxFileModelOutput";
import { publishSandboxFiles } from "#services/codingWorkspacePublish";
import { requestBrowser } from "./browserHandlers";
import { BrowserScreenshotCapture } from "./browserInspectSchemas";

export const BrowserScreenshotLive = Effect.fn("ai.BrowserScreenshotLive")(function* (
  input: Tool.Parameters<typeof BrowserScreenshot>,
) {
  const fileName = `browser-${createId()}.${input.type === "jpeg" ? "jpg" : "png"}`;
  const capture = yield* requestBrowser({
    op: "screenshot",
    params: { ...input, fileName },
    result: BrowserScreenshotCapture,
  });

  const published = yield* publishSandboxFiles([capture.path]);

  return {
    files: published.files.map((file) => ({ name: input.element ?? "screenshot", ...file })),
    url: capture.url,
    width: capture.width,
    height: capture.height,
    modelPath: capture.modelPath,
  };
});

interface BrowserScreenshotModelOutputOptions {
  readonly output: Tool.SuccessEncoded<typeof BrowserScreenshot>;
  readonly inputModalities: ReadonlyArray<string>;
}

export const browserScreenshotModelOutput = ({
  output,
  inputModalities,
}: BrowserScreenshotModelOutputOptions) =>
  sandboxFileModelOutput({
    path: output.modelPath,
    mediaType: output.modelPath.endsWith(".png") ? "image/png" : "image/jpeg",
    filename: output.modelPath.split("/").at(-1),
    json: { ...output, files: [...output.files] },
    inputModalities,
  });
