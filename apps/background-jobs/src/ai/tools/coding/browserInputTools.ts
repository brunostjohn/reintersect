import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  BrowserClickParameters,
  BrowserDragParameters,
  BrowserFillFormParameters,
  BrowserHandleDialogParameters,
  BrowserHoverParameters,
  BrowserPressKeyParameters,
  BrowserSelectOptionParameters,
  BrowserTypeParameters,
  BrowserWaitForParameters,
} from "./browserInputSchemas";
import { BrowserActionResult } from "./browserSchemas";
import { CodingToolDependencies, CodingToolFailure } from "./common";

export const BrowserClick = Tool.make("BrowserClick", {
  dependencies: CodingToolDependencies,
  parameters: BrowserClickParameters,
  description:
    "Click an element by its ref from the latest snapshot, wait for the page to settle, and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Click")
  .annotate(InvocationStatus, { invoking: "Clicking", invoked: "Clicked" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserType = Tool.make("BrowserType", {
  dependencies: CodingToolDependencies,
  parameters: BrowserTypeParameters,
  description:
    "Type text into an editable element by ref, replacing its value, optionally pressing Enter, and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Type")
  .annotate(InvocationStatus, { invoking: "Typing", invoked: "Typed" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserFillForm = Tool.make("BrowserFillForm", {
  dependencies: CodingToolDependencies,
  parameters: BrowserFillFormParameters,
  description: "Fill several form controls by ref in one call and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Fill form")
  .annotate(InvocationStatus, { invoking: "Filling a form", invoked: "Filled a form" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserPressKey = Tool.make("BrowserPressKey", {
  dependencies: CodingToolDependencies,
  parameters: BrowserPressKeyParameters,
  description: "Press a key or chord on the focused element and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Press key")
  .annotate(InvocationStatus, { invoking: "Pressing a key", invoked: "Pressed a key" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserHover = Tool.make("BrowserHover", {
  dependencies: CodingToolDependencies,
  parameters: BrowserHoverParameters,
  description: "Hover an element by ref and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Hover")
  .annotate(InvocationStatus, { invoking: "Hovering", invoked: "Hovered" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const BrowserSelectOption = Tool.make("BrowserSelectOption", {
  dependencies: CodingToolDependencies,
  parameters: BrowserSelectOptionParameters,
  description:
    "Select one or more options in a select element by ref and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Select option")
  .annotate(InvocationStatus, { invoking: "Selecting an option", invoked: "Selected an option" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const BrowserDrag = Tool.make("BrowserDrag", {
  dependencies: CodingToolDependencies,
  parameters: BrowserDragParameters,
  description: "Drag one element onto another by their refs and return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Drag")
  .annotate(InvocationStatus, { invoking: "Dragging", invoked: "Dragged" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const BrowserWaitFor = Tool.make("BrowserWaitFor", {
  dependencies: CodingToolDependencies,
  parameters: BrowserWaitForParameters,
  description:
    "Wait until text appears or disappears on the page, or pause for a few seconds, then return the updated snapshot.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Wait")
  .annotate(InvocationStatus, { invoking: "Waiting on the page", invoked: "Waited on the page" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const BrowserHandleDialog = Tool.make("BrowserHandleDialog", {
  dependencies: CodingToolDependencies,
  parameters: BrowserHandleDialogParameters,
  description:
    "Accept or dismiss the open alert, confirm, or prompt dialog. Other page actions fail while a dialog is open.",
  success: BrowserActionResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Handle dialog")
  .annotate(InvocationStatus, { invoking: "Answering a dialog", invoked: "Answered a dialog" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);
