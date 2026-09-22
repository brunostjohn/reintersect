import { Schema } from "effect";
import {
  BrowserActionResult,
  BrowserElement,
  BrowserPartialPageFields,
  BrowserRef,
  BrowserTab,
} from "./browserSchemas";

export const BrowserScreenshotParameters = {
  ref: Schema.optional(
    BrowserRef.annotations({
      description: "Capture only this element. Wins over fullPage. Omit for the viewport.",
    }),
  ),
  element: Schema.optional(
    BrowserElement.annotations({ description: "Description of the captured element." }),
  ),
  fullPage: Schema.optional(
    Schema.Boolean.pipe(
      Schema.annotations({ description: "Capture the whole scrollable page. Defaults to false." }),
    ),
  ),
  type: Schema.optional(
    Schema.Literal("png", "jpeg").pipe(
      Schema.annotations({ description: "Image format. Defaults to png." }),
    ),
  ),
  scale: Schema.optional(
    Schema.Literal("css", "device").pipe(
      Schema.annotations({
        description:
          "css (default) captures one pixel per CSS pixel; device keeps the pixel ratio.",
      }),
    ),
  ),
};

export const BrowserScreenshotCapture = Schema.Struct({
  path: Schema.String,
  modelPath: Schema.String,
  width: Schema.NonNegativeInt,
  height: Schema.NonNegativeInt,
  bytes: Schema.NonNegativeInt,
  url: Schema.optional(Schema.String),
});

export const BrowserScreenshotResult = Schema.Struct({
  files: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      attachmentId: Schema.String,
      fileName: Schema.String,
      mimeType: Schema.String,
      fileSize: Schema.NonNegativeInt,
    }),
  ),
  url: Schema.optional(Schema.String),
  width: Schema.NonNegativeInt,
  height: Schema.NonNegativeInt,
  modelPath: Schema.String,
});

export const BrowserConsoleMessagesParameters = {
  level: Schema.optionalWith(
    Schema.Literal("error", "warning", "info", "all").pipe(
      Schema.annotations({
        description: "Lowest severity to include: error (default), warning, info, or all.",
      }),
    ),
    { default: () => "error" as const },
  ),
  all: Schema.optionalWith(
    Schema.Boolean.pipe(
      Schema.annotations({
        description: "Include messages from before the last navigation. Defaults to false.",
      }),
    ),
    { default: () => false },
  ),
};

export const BrowserConsoleMessagesResult = Schema.Struct({
  messages: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.String, at: Schema.String }),
  ),
  count: Schema.NonNegativeInt,
});

export const BrowserNetworkRequestsParameters = {
  filter: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(500),
      Schema.annotations({ description: "Only list requests whose URL contains this text." }),
    ),
  ),
  static: Schema.optionalWith(
    Schema.Boolean.pipe(
      Schema.annotations({
        description: "Include images, fonts, stylesheets, and scripts. Defaults to false.",
      }),
    ),
    { default: () => false },
  ),
};

export const BrowserNetworkRequestsResult = Schema.Struct({
  requests: Schema.Array(
    Schema.Struct({
      index: Schema.NonNegativeInt,
      method: Schema.String,
      url: Schema.String,
      status: Schema.optionalWith(Schema.Int, { nullable: true }),
      resourceType: Schema.String,
      failure: Schema.optionalWith(Schema.String, { nullable: true }),
    }),
  ),
  count: Schema.NonNegativeInt,
});

export const BrowserNetworkRequestParameters = {
  index: Schema.NonNegativeInt.pipe(
    Schema.annotations({ description: "Request index from BrowserNetworkRequests." }),
  ),
  part: Schema.optionalWith(
    Schema.Literal(
      "summary",
      "requestHeaders",
      "requestBody",
      "responseHeaders",
      "responseBody",
    ).pipe(
      Schema.annotations({
        description: "Part of the request to read. Defaults to summary. Bodies are capped.",
      }),
    ),
    { default: () => "summary" as const },
  ),
};

export const BrowserNetworkRequestResult = Schema.Struct({
  index: Schema.NonNegativeInt,
  part: Schema.String,
  value: Schema.String,
});

export const BrowserResizeParameters = {
  width: Schema.Int.pipe(
    Schema.between(240, 3840),
    Schema.annotations({ description: "Viewport width in CSS pixels, 240 to 3840." }),
  ),
  height: Schema.Int.pipe(
    Schema.between(240, 3840),
    Schema.annotations({ description: "Viewport height in CSS pixels, 240 to 3840." }),
  ),
};

export const BrowserEmulateMediaParameters = {
  colorScheme: Schema.optional(
    Schema.Literal("light", "dark", "no-preference").pipe(
      Schema.annotations({ description: "Emulated prefers-color-scheme." }),
    ),
  ),
  reducedMotion: Schema.optional(
    Schema.Literal("reduce", "no-preference").pipe(
      Schema.annotations({ description: "Emulated prefers-reduced-motion." }),
    ),
  ),
  forcedColors: Schema.optional(
    Schema.Literal("active", "none").pipe(
      Schema.annotations({ description: "Emulated forced-colors mode." }),
    ),
  ),
  contrast: Schema.optional(
    Schema.Literal("more", "no-preference").pipe(
      Schema.annotations({ description: "Emulated prefers-contrast." }),
    ),
  ),
  media: Schema.optional(
    Schema.Literal("screen", "print").pipe(
      Schema.annotations({ description: "Emulated media type." }),
    ),
  ),
};

export const BrowserEvaluateParameters = {
  function: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(20_000),
    Schema.annotations({
      description:
        "JavaScript function run in the page, such as () => document.title, or (element) => element.textContent with ref.",
    }),
  ),
  ref: Schema.optional(
    BrowserRef.annotations({ description: "Pass this element to the function. Omit for page." }),
  ),
  element: Schema.optional(
    BrowserElement.annotations({ description: "Description of the element passed with ref." }),
  ),
};

export const BrowserEvaluateResult = Schema.Struct({
  ...BrowserActionResult.fields,
  value: Schema.optional(Schema.String),
  valueTruncated: Schema.optional(Schema.Boolean),
});

export const BrowserTabsParameters = {
  action: Schema.Literal("list", "new", "close", "select").pipe(
    Schema.annotations({ description: "Tab action: list, new, close, or select." }),
  ),
  index: Schema.optional(
    Schema.NonNegativeInt.pipe(
      Schema.annotations({
        description: "Tab index for select or close. close without index closes the current tab.",
      }),
    ),
  ),
  url: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(2048),
      Schema.annotations({ description: "URL to open in the new tab with action new." }),
    ),
  ),
};

const BrowserTabCount = Schema.Union(Schema.NonNegativeInt, Schema.Array(BrowserTab));

export const BrowserTabsResult = Schema.Struct({
  ...BrowserPartialPageFields,
  tabs: Schema.optional(BrowserTabCount),
  closed: Schema.optional(Schema.Boolean),
});

export const BrowserCloseResult = Schema.Struct({
  ...BrowserPartialPageFields,
  closed: Schema.Boolean,
  tabs: Schema.optional(BrowserTabCount),
});
