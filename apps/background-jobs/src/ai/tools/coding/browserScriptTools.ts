import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  EvalPlaywrightScriptParameters,
  PlaywrightScriptResult,
  RunPlaywrightScriptParameters,
} from "./browserScriptSchemas";
import { CodingToolDependencies, CodingToolFailure } from "./common";

export const EvalPlaywrightScript = Tool.make("EvalPlaywrightScript", {
  dependencies: CodingToolDependencies,
  parameters: EvalPlaywrightScriptParameters,
  description:
    "Last resort: prefer the Browser* tools. Runs an inline async arrow function against the live browser session, taking one scope object { page, context, browser, playwright, cdp, CDP, remoteDebuggingPort }: page is the current tab, cdp() opens a CDPSession for it, CDP is chrome-remote-interface. The script runs in Node inside the browser daemon, not in the page: document and window do not exist there, so reach the DOM through page.evaluate or page.locator. Listeners and routes end with the script, and a hanging script costs the browser session.",
  success: PlaywrightScriptResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Run Playwright script")
  .annotate(InvocationStatus, {
    invoking: "Running a Playwright script",
    invoked: "Ran a Playwright script",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const RunPlaywrightScript = Tool.make("RunPlaywrightScript", {
  dependencies: CodingToolDependencies,
  parameters: RunPlaywrightScriptParameters,
  description:
    "Last resort: prefer the Browser* tools. Runs a sandbox .mjs file whose default export is an async function taking the scope object { page, context, browser, playwright, cdp, CDP, remoteDebuggingPort } against the live browser session. Same rules as EvalPlaywrightScript, Node scope included: use page.evaluate for the DOM.",
  success: PlaywrightScriptResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Run Playwright file")
  .annotate(InvocationStatus, {
    invoking: "Running a Playwright file",
    invoked: "Ran a Playwright file",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);
