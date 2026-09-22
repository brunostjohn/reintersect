import { Schema } from "effect";
import { BrowserActionResult } from "./browserSchemas";

const TimeoutSeconds = Schema.optionalWith(
  Schema.Int.pipe(
    Schema.between(1, 120),
    Schema.annotations({
      description: "Seconds the script may run, 1 to 120. Defaults to 60.",
    }),
  ),
  { default: () => 60 },
);

export const EvalPlaywrightScriptParameters = {
  script: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(60_000),
    Schema.annotations({
      description:
        "Async arrow function source, such as async ({ page }) => page.title(). It runs in Node, so read DOM values through page.evaluate. Its JSON-serializable return value comes back as value.",
    }),
  ),
  timeoutSeconds: TimeoutSeconds,
};

export const RunPlaywrightScriptParameters = {
  filePath: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(1024),
    Schema.annotations({
      description:
        "Sandbox path of an .mjs file whose default export is the async function to run. Relative paths resolve like ReadFile.",
    }),
  ),
  timeoutSeconds: TimeoutSeconds,
};

export const PlaywrightScriptResult = Schema.Struct({
  ...BrowserActionResult.fields,
  value: Schema.optional(Schema.String),
  valueTruncated: Schema.optional(Schema.Boolean),
  logs: Schema.Array(Schema.String),
  durationMs: Schema.NonNegativeInt,
});
