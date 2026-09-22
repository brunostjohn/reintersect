import type { Tool } from "@effect/ai";
import type { EvalPlaywrightScript, RunPlaywrightScript } from "./tools";
import { Effect } from "effect";
import { scriptTimeoutMs } from "#services/codingBrowserProtocol";
import { CodingWorkspace } from "#services/codingWorkspace";
import { regularFileSize } from "#services/codingWorkspacePaths";
import { requestBrowser } from "./browserHandlers";
import { PlaywrightScriptResult } from "./browserScriptSchemas";

export const EvalPlaywrightScriptLive = (input: Tool.Parameters<typeof EvalPlaywrightScript>) =>
  requestBrowser({
    op: "evalScript",
    params: { script: input.script, timeoutMs: input.timeoutSeconds * 1000 },
    result: PlaywrightScriptResult,
    timeoutMs: scriptTimeoutMs(input.timeoutSeconds),
  });

export const RunPlaywrightScriptLive = Effect.fn("ai.RunPlaywrightScriptLive")(function* (
  input: Tool.Parameters<typeof RunPlaywrightScript>,
) {
  const workspace = yield* CodingWorkspace;

  const located = yield* workspace.filePath({ path: input.filePath });
  yield* regularFileSize(located);

  return yield* requestBrowser({
    op: "runScriptFile",
    params: { filePath: located.absolute, timeoutMs: input.timeoutSeconds * 1000 },
    result: PlaywrightScriptResult,
    timeoutMs: scriptTimeoutMs(input.timeoutSeconds),
  });
});
