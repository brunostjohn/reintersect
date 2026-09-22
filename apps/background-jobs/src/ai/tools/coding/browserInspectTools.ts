import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  BrowserCloseResult,
  BrowserConsoleMessagesParameters,
  BrowserConsoleMessagesResult,
  BrowserEmulateMediaParameters,
  BrowserEvaluateParameters,
  BrowserEvaluateResult,
  BrowserNetworkRequestParameters,
  BrowserNetworkRequestResult,
  BrowserNetworkRequestsParameters,
  BrowserNetworkRequestsResult,
  BrowserResizeParameters,
  BrowserScreenshotParameters,
  BrowserScreenshotResult,
  BrowserTabsParameters,
  BrowserTabsResult,
} from "./browserInspectSchemas";
import { BrowserActionResult } from "./browserSchemas";
import { CodingToolDependencies, CodingToolFailure } from "./common";

export const BrowserScreenshot = Tool.make("BrowserScreenshot", {
  dependencies: CodingToolDependencies,
  parameters: BrowserScreenshotParameters,
  description:
    "Capture the viewport, the full page, or one element by ref. You see the image, and it is published as an attachment: show it with FileDownload. Use it only to check visuals; read state with BrowserSnapshot.",
  success: BrowserScreenshotResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Take screenshot")
  .annotate(InvocationStatus, { invoking: "Taking a screenshot", invoked: "Took a screenshot" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const BrowserConsoleMessages = Tool.make("BrowserConsoleMessages", {
  dependencies: CodingToolDependencies,
  parameters: BrowserConsoleMessagesParameters,
  description:
    "List console messages from the current page, errors by default. Read errors before claiming a page works.",
  success: BrowserConsoleMessagesResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Read console")
  .annotate(InvocationStatus, { invoking: "Reading the console", invoked: "Read the console" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserNetworkRequests = Tool.make("BrowserNetworkRequests", {
  dependencies: CodingToolDependencies,
  parameters: BrowserNetworkRequestsParameters,
  description:
    "List numbered network requests made since the last navigation, with status and failure. Static assets are hidden unless static is true.",
  success: BrowserNetworkRequestsResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List requests")
  .annotate(InvocationStatus, {
    invoking: "Listing network requests",
    invoked: "Listed network requests",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserNetworkRequest = Tool.make("BrowserNetworkRequest", {
  dependencies: CodingToolDependencies,
  parameters: BrowserNetworkRequestParameters,
  description:
    "Read one request from BrowserNetworkRequests by index: summary, headers, or a capped body.",
  success: BrowserNetworkRequestResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Read request")
  .annotate(InvocationStatus, { invoking: "Reading a request", invoked: "Read a request" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserResize = Tool.make("BrowserResize", {
  dependencies: CodingToolDependencies,
  parameters: BrowserResizeParameters,
  description:
    "Resize the browser viewport, for example 390 by 844 for a phone, and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Resize viewport")
  .annotate(InvocationStatus, {
    invoking: "Resizing the viewport",
    invoked: "Resized the viewport",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserEmulateMedia = Tool.make("BrowserEmulateMedia", {
  dependencies: CodingToolDependencies,
  parameters: BrowserEmulateMediaParameters,
  description:
    "Emulate color scheme, reduced motion, forced colors, contrast, or print media for the current page.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Emulate media")
  .annotate(InvocationStatus, { invoking: "Emulating media", invoked: "Emulated media" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserEvaluate = Tool.make("BrowserEvaluate", {
  dependencies: CodingToolDependencies,
  parameters: BrowserEvaluateParameters,
  description:
    "Run a JavaScript function in the page, or on one element by ref, and return its JSON value with the updated snapshot.",
  success: BrowserEvaluateResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Evaluate")
  .annotate(InvocationStatus, {
    invoking: "Evaluating in the page",
    invoked: "Evaluated in the page",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserTabs = Tool.make("BrowserTabs", {
  dependencies: CodingToolDependencies,
  parameters: BrowserTabsParameters,
  description: "List, open, select, or close browser tabs.",
  success: BrowserTabsResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Manage tabs")
  .annotate(InvocationStatus, { invoking: "Managing tabs", invoked: "Managed tabs" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserClose = Tool.make("BrowserClose", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description:
    "Close the current tab. Closing the last tab resets cookies and storage; the browser itself exits after 5 idle minutes.",
  success: BrowserCloseResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Close tab")
  .annotate(InvocationStatus, { invoking: "Closing a tab", invoked: "Closed a tab" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);
