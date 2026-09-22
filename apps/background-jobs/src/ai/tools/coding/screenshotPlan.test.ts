import { Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { compileScreenshotPlan, screenshotTargetSelection } from "./screenshotPlan";
import {
  type CaptureScreenshotInput,
  CaptureScreenshotInput as InputSchema,
} from "./screenshotSchemas";

const OUTPUT_DIR = "/tmp/reintersect-shots-abc";

const plan = (input: Partial<CaptureScreenshotInput>) =>
  compileScreenshotPlan({
    input: { path: "/", url: "http://127.0.0.1:5173/", ...input },
    targetUrl: "http://127.0.0.1:5173/",
    outputDir: OUTPUT_DIR,
    playwright: SANDBOX_IMAGE_MANIFEST.playwright,
  });

const steps = (count: number) => Array.from({ length: count }, () => ({ press: "Enter" }));

const decodes = (value: unknown) => Either.isRight(Schema.decodeUnknownEither(InputSchema)(value));

describe("compileScreenshotPlan", () => {
  it("fills the viewport, color scheme, scale, and timeout the runner needs", () => {
    const compiled = Either.getOrThrow(plan({}));

    expect(compiled).toMatchObject({
      target: "http://127.0.0.1:5173/",
      viewport: { width: 1280, height: 800 },
      colorScheme: "light",
      fullPage: false,
      deviceScaleFactor: 1,
      timeoutMs: 30_000,
      outputDir: OUTPUT_DIR,
      launchArgs: SANDBOX_IMAGE_MANIFEST.playwright.launchArgs,
      packagePath: SANDBOX_IMAGE_MANIFEST.playwright.packagePath,
    });
    expect(compiled.storageStatePath).toBeUndefined();
  });

  it("appends one final capture when no step takes a screenshot", () => {
    const compiled = Either.getOrThrow(plan({ steps: [{ click: "#open" }] }));

    expect(compiled.steps).toStrictEqual([
      { click: "#open" },
      { screenshot: { name: "final", path: `${OUTPUT_DIR}/01-final.png` } },
    ]);
  });

  it("rejects more than twenty captures in one call", () => {
    const captures = Array.from({ length: 21 }, (_, index) => ({
      screenshot: { name: `shot-${index}` },
    }));

    expect(Either.isLeft(plan({ steps: captures }))).toBe(true);
    expect(Either.isRight(plan({ steps: captures.slice(0, 20) }))).toBe(true);
  });
});

describe("screenshotTargetSelection", () => {
  it("points a preview capture at the sandbox loopback address", () => {
    const selection = screenshotTargetSelection({ path: "/dashboard", previewId: "preview-1" });

    expect(Either.getOrThrow(selection)).toStrictEqual({
      kind: "preview",
      previewId: "preview-1",
    });
  });

  it("rejects a call that names neither or both targets", () => {
    expect(Either.isLeft(screenshotTargetSelection({ path: "/" }))).toBe(true);
    expect(
      Either.isLeft(
        screenshotTargetSelection({
          path: "/",
          url: "http://example.test/",
          previewId: "preview-1",
        }),
      ),
    ).toBe(true);
  });
});

describe("CaptureScreenshot parameters", () => {
  it("bounds the step list at forty entries", () => {
    expect(decodes({ url: "http://example.test/", steps: steps(40) })).toBe(true);
    expect(decodes({ url: "http://example.test/", steps: steps(41) })).toBe(false);
  });

  it("requires a rooted path and an http target", () => {
    expect(decodes({ previewId: "preview-1", path: "dashboard" })).toBe(false);
    expect(decodes({ url: "file:///etc/passwd" })).toBe(false);
    expect(Schema.decodeUnknownSync(InputSchema)({ previewId: "preview-1" }).path).toBe("/");
  });
});
