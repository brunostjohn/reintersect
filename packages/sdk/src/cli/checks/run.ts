import type { CheckedApp, CheckFinding, CheckInput, Findings } from "./types";
import { Array, Effect, Option } from "effect";
import { effectFnFindings } from "./effectFn";
import { escalationFindings } from "./escalation";
import { errorFinding } from "./findings";
import { iconFindings } from "./icons";
import { jsxBlockFindings } from "./jsxBlocks";
import { exportFindings, nameFindings } from "./names";
import { patternFindings } from "./patterns";
import { renderBlocks } from "./render";
import { schemaFindings } from "./schemas";
import { stateFindings } from "./state";
import { treeFindings } from "./trees";

const manifestFallback = (app: CheckedApp, findings: Findings): ReadonlyArray<CheckFinding> =>
  Array.some(findings, ({ severity }) => severity === "error")
    ? []
    : Option.toArray(
        Option.map(app.manifestError, (message) =>
          errorFinding({
            code: "manifest-invalid",
            message: `Reintersect would reject this app's manifest: ${message}`,
            file: app.entry,
          }),
        ),
      );

export const runChecks = Effect.fn("cli.check.run")(function* (input: CheckInput) {
  const { app } = input;

  const rendered = yield* renderBlocks(app.spec, input.devVars);
  const findings = [
    ...exportFindings(app),
    ...nameFindings(app.spec),
    ...(yield* schemaFindings(app.spec)),
    ...(yield* stateFindings(app.spec.blocks)),
    ...rendered.findings,
    ...(yield* treeFindings(app.spec, rendered.rendered)),
    ...iconFindings(app.spec),
    ...patternFindings(app.spec),
    ...jsxBlockFindings(input),
    ...effectFnFindings(input.sources),
    ...(yield* escalationFindings(input)),
  ];

  return [...findings, ...manifestFallback(app, findings)];
});
