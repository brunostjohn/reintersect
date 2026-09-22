import type { SandboxImageManifest } from "#services/codingSandboxImage";
import type { CaptureScreenshotInput, ScreenshotStep } from "./screenshotSchemas";
import { Array, Either } from "effect";
import { CodingActionableError } from "./errors";
import { isScreenshotStep } from "./screenshotSchemas";

const DEFAULT_VIEWPORT = { width: 1280, height: 800 } as const;
const DEFAULT_TIMEOUT_MS = 30_000;
const FINAL_SCREENSHOT_NAME = "final";
const MAX_SCREENSHOT_STEPS = 20;

export type ScreenshotTarget =
  | { readonly kind: "preview"; readonly previewId: string }
  | { readonly kind: "url"; readonly url: string };

export const screenshotTargetSelection = ({
  url,
  previewId,
}: CaptureScreenshotInput): Either.Either<ScreenshotTarget, CodingActionableError> => {
  if (previewId !== undefined && url === undefined) {
    return Either.right({ kind: "preview", previewId });
  }
  if (url !== undefined && previewId === undefined) {
    return Either.right({ kind: "url", url });
  }

  return Either.left(
    new CodingActionableError({
      code: "SCREENSHOT_FAILED",
      message: "Pass exactly one of url or previewId.",
      suggestedRecovery:
        "Capture a running preview with previewId and a local path, or any other page with url.",
    }),
  );
};

const plannedSteps = (steps: ReadonlyArray<ScreenshotStep>, outputDir: string) =>
  steps.map((step, position) => {
    if (!isScreenshotStep(step)) return step;

    const ordinal = Array.filter(steps.slice(0, position), isScreenshotStep).length + 1;
    const fileName = `${String(ordinal).padStart(2, "0")}-${step.screenshot.name}.png`;

    return { screenshot: { name: step.screenshot.name, path: `${outputDir}/${fileName}` } };
  });

export interface CompileScreenshotPlanOptions {
  readonly input: CaptureScreenshotInput;
  readonly targetUrl: string;
  readonly outputDir: string;
  readonly playwright: SandboxImageManifest["playwright"];
  readonly storageStatePath?: string;
}

export const compileScreenshotPlan = ({
  input,
  targetUrl,
  outputDir,
  playwright,
  storageStatePath,
}: CompileScreenshotPlanOptions) => {
  const requested = input.steps ?? [];
  if (Array.filter(requested, isScreenshotStep).length > MAX_SCREENSHOT_STEPS) {
    return Either.left(
      new CodingActionableError({
        code: "SCREENSHOT_FAILED",
        message: "One capture can take at most 20 screenshots.",
        suggestedRecovery: "Split the walkthrough across several CaptureScreenshot calls.",
      }),
    );
  }

  const steps =
    Array.filter(requested, isScreenshotStep).length === 0
      ? [...requested, { screenshot: { name: FINAL_SCREENSHOT_NAME } }]
      : requested;

  return Either.right({
    target: targetUrl,
    viewport: input.viewport ?? DEFAULT_VIEWPORT,
    colorScheme: input.colorScheme ?? "light",
    fullPage: input.fullPage ?? false,
    deviceScaleFactor: input.deviceScaleFactor ?? 1,
    storageStatePath,
    timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    outputDir,
    launchArgs: playwright.launchArgs,
    packagePath: playwright.packagePath,
    steps: plannedSteps(steps, outputDir),
  });
};
