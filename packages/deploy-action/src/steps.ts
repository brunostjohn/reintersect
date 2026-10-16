import type { CheckFinding } from "./cliReports";
import type { Annotation, DeployTarget, ProjectSession } from "./types";
import { Path } from "@effect/platform";
import { Array, Effect, Match, Redacted } from "effect";
import { CheckReportSchema, DeployReportSchema, decodeCliReport } from "./cliReports";
import {
  CheckAbortedError,
  CheckFailedError,
  DeployRejectedError,
  PreviewOnlyDeployError,
  ReintersectCliFailedError,
} from "./errors";
import { ActionToolkit, ReintersectCli } from "./services";

const DEPLOY_TARGET_FORBIDDEN_TAG = "ReintersectAppDeployTargetForbiddenError";

const sessionEnv = ({ appId, baseUrl, deployToken }: ProjectSession) => ({
  REINTERSECT_API_KEY: Redacted.value(deployToken),
  REINTERSECT_APP_ID: appId,
  REINTERSECT_BASE_URL: baseUrl,
});

const isError = (finding: CheckFinding) => finding.severity === "error";

const rejectionOf = ({ tag, message }: { readonly tag: string; readonly message: string }) =>
  Match.value(tag).pipe(
    Match.when(DEPLOY_TARGET_FORBIDDEN_TAG, () => new PreviewOnlyDeployError()),
    Match.orElse(() => new DeployRejectedError({ tag, detail: message })),
  );

export const checkApp = Effect.fn("deployAction.check")(function* (session: ProjectSession) {
  const cli = yield* ReintersectCli;
  const toolkit = yield* ActionToolkit;
  const path = yield* Path.Path;

  const capture = yield* cli.capture({
    directory: session.directory,
    args: ["check", "--json"],
    env: sessionEnv(session),
  });
  const report = yield* decodeCliReport({
    command: "check",
    schema: CheckReportSchema,
    capture,
  });
  const findings = yield* "findings" in report
    ? Effect.succeed(report.findings)
    : Effect.fail(new CheckAbortedError({ tag: report.error.tag, detail: report.error.message }));

  const annotationOf = (finding: CheckFinding): Annotation => ({
    title: finding.code,
    file:
      finding.file === undefined
        ? undefined
        : path.relative(toolkit.context.workspace, path.resolve(session.directory, finding.file)),
    startLine: finding.line,
    endLine: finding.endLine,
    startColumn: finding.column,
    endColumn: finding.endColumn,
  });

  yield* Effect.forEach(findings, (finding) =>
    Match.value(finding.severity).pipe(
      Match.when("error", () => toolkit.error(finding.message, annotationOf(finding))),
      Match.when("warning", () => toolkit.warning(finding.message, annotationOf(finding))),
      Match.orElse(() => toolkit.notice(finding.message, annotationOf(finding))),
    ),
  );

  const errors = Array.filter(findings, isError).length;

  yield* Effect.when(Effect.fail(new CheckFailedError({ errors })), () => errors > 0);
  yield* Effect.when(
    Effect.fail(new ReintersectCliFailedError({ command: "check", exitCode: capture.exitCode })),
    () => capture.exitCode !== 0,
  );
});

export interface DeployAppOptions {
  readonly session: ProjectSession;
  readonly target: DeployTarget;
}

export const deployApp = Effect.fn("deployAction.deploy")(function* ({
  session,
  target,
}: DeployAppOptions) {
  const cli = yield* ReintersectCli;

  const capture = yield* cli.capture({
    directory: session.directory,
    args: target === "preview" ? ["deploy", "--json", "--preview"] : ["deploy", "--json"],
    env: sessionEnv(session),
  });
  const report = yield* decodeCliReport({
    command: "deploy",
    schema: DeployReportSchema,
    capture,
  });

  return yield* "version" in report
    ? Effect.succeed(report.version)
    : Effect.fail(rejectionOf(report.error));
});
