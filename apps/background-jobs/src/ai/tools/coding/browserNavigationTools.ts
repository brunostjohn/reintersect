import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  BrowserActionResult,
  BrowserFindParameters,
  BrowserFindResult,
  BrowserNavigateParameters,
  BrowserOpenPreviewParameters,
  BrowserSnapshotParameters,
  BrowserSnapshotResult,
} from "./browserSchemas";
import { CodingToolDependencies, CodingToolFailure } from "./common";

export const BrowserNavigate = Tool.make("BrowserNavigate", {
  dependencies: CodingToolDependencies,
  parameters: BrowserNavigateParameters,
  description:
    "Open a URL in the sandbox's headless Chromium and return an aria snapshot with element refs. For a running preview use BrowserOpenPreview instead. The session keeps tabs, cookies, and storage across calls.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Open page")
  .annotate(InvocationStatus, { invoking: "Opening a page", invoked: "Opened a page" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserOpenPreview = Tool.make("BrowserOpenPreview", {
  dependencies: CodingToolDependencies,
  parameters: BrowserOpenPreviewParameters,
  description:
    "Open a preview from StartPreview or ListPreviews in the sandbox browser, over loopback by default, and return an aria snapshot with element refs. Use origin public only when the app needs its public hostname.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Open preview")
  .annotate(InvocationStatus, { invoking: "Opening a preview", invoked: "Opened a preview" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserNavigateBack = Tool.make("BrowserNavigateBack", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description: "Go back one page in the current tab's history and return the new snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Go back")
  .annotate(InvocationStatus, { invoking: "Going back", invoked: "Went back" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserSnapshot = Tool.make("BrowserSnapshot", {
  dependencies: CodingToolDependencies,
  parameters: BrowserSnapshotParameters,
  description:
    "Return a full aria snapshot of the current page with fresh element refs. Take one after navigation or page changes; old refs stop working.",
  success: BrowserSnapshotResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Snapshot page")
  .annotate(InvocationStatus, { invoking: "Reading the page", invoked: "Read the page" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserFind = Tool.make("BrowserFind", {
  dependencies: CodingToolDependencies,
  parameters: BrowserFindParameters,
  description:
    "Search a fresh full snapshot of the current page for text and return up to 50 matching lines with their refs.",
  success: BrowserFindResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Find on page")
  .annotate(InvocationStatus, { invoking: "Searching the page", invoked: "Searched the page" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
