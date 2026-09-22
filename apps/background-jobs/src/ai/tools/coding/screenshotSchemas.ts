import { Schema } from "effect";

const Selector = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512));
const HttpUrl = Schema.String.pipe(Schema.pattern(/^https?:\/\//u), Schema.maxLength(2048));
const ScreenshotName = Schema.String.pipe(Schema.pattern(/^[a-z0-9][a-z0-9-]{0,40}$/u));

const GotoStep = Schema.Struct({
  goto: HttpUrl.pipe(
    Schema.annotations({ description: "Absolute http or https URL to open in the same tab." }),
  ),
}).annotations({ description: "Navigate to another page before continuing." });

const ClickStep = Schema.Struct({
  click: Selector.pipe(
    Schema.annotations({ description: "CSS selector of the element to click." }),
  ),
}).annotations({ description: "Click the first element matching a selector." });

const FillStep = Schema.Struct({
  fill: Schema.Struct({
    selector: Selector.pipe(
      Schema.annotations({ description: "CSS selector of the input or textarea to fill." }),
    ),
    text: Schema.String.pipe(
      Schema.maxLength(10_000),
      Schema.annotations({ description: "Text written into the field, replacing its value." }),
    ),
  }).annotations({ description: "Field to fill and the text to write into it." }),
}).annotations({ description: "Replace the value of a form field." });

const PressStep = Schema.Struct({
  press: Schema.String.pipe(
    Schema.maxLength(64),
    Schema.annotations({
      description: 'Key or chord sent to the page, such as "Enter" or "Control+A".',
    }),
  ),
}).annotations({ description: "Send a keyboard key to the focused element." });

const HoverStep = Schema.Struct({
  hover: Selector.pipe(
    Schema.annotations({ description: "CSS selector of the element to hover." }),
  ),
}).annotations({ description: "Hover the first element matching a selector." });

const WaitForStep = Schema.Struct({
  waitFor: Schema.Struct({
    selector: Schema.optional(
      Selector.pipe(
        Schema.annotations({ description: "CSS selector that must appear before continuing." }),
      ),
    ),
    ms: Schema.optional(
      Schema.Int.pipe(
        Schema.between(0, 30_000),
        Schema.annotations({ description: "Fixed pause in milliseconds, 0 to 30000." }),
      ),
    ),
    url: Schema.optional(
      Schema.String.pipe(
        Schema.maxLength(2048),
        Schema.annotations({
          description: "URL or glob pattern the page must reach before continuing.",
        }),
      ),
    ),
  }).annotations({ description: "What to wait for; pass one of selector, ms, or url." }),
}).annotations({ description: "Wait for an element, a fixed delay, or a navigation." });

const ScrollStep = Schema.Struct({
  scroll: Schema.Struct({
    selector: Schema.optional(
      Selector.pipe(Schema.annotations({ description: "CSS selector to scroll into view." })),
    ),
    y: Schema.optional(
      Schema.Int.pipe(
        Schema.annotations({ description: "Absolute vertical scroll offset in pixels." }),
      ),
    ),
  }).annotations({ description: "Where to scroll; pass one of selector or y." }),
}).annotations({ description: "Scroll the page to an element or an offset." });

const ScreenshotStepAction = Schema.Struct({
  screenshot: Schema.Struct({
    name: ScreenshotName.pipe(
      Schema.annotations({
        description:
          "Lowercase name for this capture, letters, digits and hyphens, at most 41 characters.",
      }),
    ),
  }).annotations({ description: "Name the PNG this step captures." }),
}).annotations({ description: "Capture a PNG of the page as it looks now." });

export const ScreenshotStep = Schema.Union(
  GotoStep,
  ClickStep,
  FillStep,
  PressStep,
  HoverStep,
  WaitForStep,
  ScrollStep,
  ScreenshotStepAction,
).annotations({ description: "One browser step, run in order before the page settles." });
export type ScreenshotStep = typeof ScreenshotStep.Type;

export const isScreenshotStep = (step: ScreenshotStep): step is typeof ScreenshotStepAction.Type =>
  "screenshot" in step;

export const CaptureScreenshotParameters = {
  url: Schema.optional(
    HttpUrl.pipe(
      Schema.annotations({
        description: "Absolute http or https URL to open. Pass this or previewId, never both.",
      }),
    ),
  ),
  previewId: Schema.optional(
    Schema.String.pipe(
      Schema.annotations({
        description:
          "Preview ID from StartPreview or ListPreviews. The page is opened over loopback, not through the public preview URL. Pass this or url, never both.",
      }),
    ),
  ),
  path: Schema.optionalWith(
    Schema.String.pipe(
      Schema.pattern(/^\//u),
      Schema.maxLength(2048),
      Schema.annotations({
        description: 'Path and query opened on the preview, starting with "/". Ignored with url.',
      }),
    ),
    { default: () => "/" },
  ),
  viewport: Schema.optional(
    Schema.Struct({
      width: Schema.Int.pipe(
        Schema.between(320, 3840),
        Schema.annotations({ description: "Viewport width in CSS pixels, 320 to 3840." }),
      ),
      height: Schema.Int.pipe(
        Schema.between(320, 3840),
        Schema.annotations({ description: "Viewport height in CSS pixels, 320 to 3840." }),
      ),
    }).annotations({ description: "Browser viewport size. Defaults to 1280 by 800." }),
  ),
  colorScheme: Schema.optional(
    Schema.Literal("light", "dark").pipe(
      Schema.annotations({ description: "Emulated color scheme. Defaults to light." }),
    ),
  ),
  fullPage: Schema.optional(
    Schema.Boolean.pipe(
      Schema.annotations({
        description:
          "Capture the whole scrollable page instead of the viewport. Defaults to false.",
      }),
    ),
  ),
  deviceScaleFactor: Schema.optional(
    Schema.Literal(1, 2).pipe(
      Schema.annotations({ description: "Pixel density of the capture, 1 or 2. Defaults to 1." }),
    ),
  ),
  storageStatePath: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(1024),
      Schema.annotations({
        description:
          "Sandbox path of a Playwright storage state JSON file that signs the browser in.",
      }),
    ),
  ),
  steps: Schema.optional(
    Schema.Array(ScreenshotStep).pipe(
      Schema.maxItems(40),
      Schema.annotations({
        description:
          "Browser steps run in order after the page loads, at most 40, of which at most 20 capture a screenshot.",
      }),
    ),
  ),
  timeoutMs: Schema.optional(
    Schema.Int.pipe(
      Schema.between(1000, 120_000),
      Schema.annotations({
        description: "Budget for the whole capture in milliseconds, 1000 to 120000.",
      }),
    ),
  ),
};

export const CaptureScreenshotInput = Schema.Struct(CaptureScreenshotParameters);
export type CaptureScreenshotInput = typeof CaptureScreenshotInput.Type;

export const CaptureScreenshotResult = Schema.Struct({
  files: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      attachmentId: Schema.String,
      fileName: Schema.String,
      mimeType: Schema.String,
      fileSize: Schema.NonNegativeInt,
    }),
  ),
  consoleErrors: Schema.Array(Schema.String.pipe(Schema.maxLength(2000))).pipe(Schema.maxItems(50)),
  finalUrl: Schema.String,
});
