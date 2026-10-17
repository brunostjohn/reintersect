import type { CheckReport } from "#cli/ui/types";
import type { CliProject } from "./project";
import { Path } from "@effect/platform";
import { Array, Effect, Option } from "effect";
import { appIconFindings } from "#cli/checks/appIcon";
import { errorFinding, settleFindings } from "#cli/checks/findings";
import { loadCheckedApp } from "#cli/checks/load";
import { runChecks } from "#cli/checks/run";
import { readProjectSources } from "#cli/checks/sources";
import { readDevVars } from "./project";

export interface CheckReportOptions {
  readonly project: CliProject;
  readonly runtimeRoot: string;
  readonly appId: Option.Option<string>;
}

const BUILD_LOCATION = /^(.+?):(\d+):(\d+): ([\s\S]*)$/u;

const buildFinding = (message: string) =>
  Option.match(Option.fromNullable(BUILD_LOCATION.exec(message)), {
    onNone: () =>
      errorFinding({ code: "build-failed", message: `Your app doesn't build: ${message}` }),
    onSome: ([, file, line, column, text]) =>
      errorFinding({
        code: "build-failed",
        message: `Your app doesn't build: ${text ?? message}`,
        file,
        line: Number(line),
        column: Number(column),
      }),
  });

export const checkReport = Effect.fn("cli.check.report")(function* ({
  project,
  runtimeRoot,
  appId,
}: CheckReportOptions) {
  const path = yield* Path.Path;

  const entry = path.relative(project.root, project.entry);
  const sources = yield* readProjectSources(project.root);
  const devVars = yield* readDevVars(project.root);
  const findings = yield* loadCheckedApp({ project, runtimeRoot }).pipe(
    Effect.flatMap((app) =>
      Effect.zipWith(
        runChecks({ app, sources, devVars, appId }),
        appIconFindings({ app, project }),
        (checks, icon) => [...icon, ...checks],
      ),
    ),
    Effect.catchTags({
      CliBuildFailedError: ({ messages }) => Effect.succeed(Array.map(messages, buildFinding)),
      CliAppLoadError: ({ detail }) =>
        Effect.succeed([
          errorFinding({
            code: "app-load-failed",
            message: `Couldn't load your app: ${detail}`,
            file: entry,
          }),
        ]),
      CliAppExportError: () =>
        Effect.succeed([
          errorFinding({
            code: "app-export-missing",
            message: `${entry} doesn't export a Reintersect app.`,
            hint: "Add export const app = createReintersectApp({ ... }) to it.",
            file: entry,
          }),
        ]),
    }),
  );

  return { findings: settleFindings(findings) } satisfies CheckReport;
});
