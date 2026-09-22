import type { Tool } from "@effect/ai";
import type { CaptureScreenshot } from "./screenshotTools";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { shellQuote } from "#services/codingWorkspaceHelpers";
import { regularFileSize } from "#services/codingWorkspacePaths";
import { publishSandboxFiles } from "#services/codingWorkspacePublish";
import { STDERR_CONTEXT_LIMIT } from "./common";
import { CodingActionableError } from "./errors";
import { compileScreenshotPlan, screenshotTargetSelection } from "./screenshotPlan";

const RUNNER_GRACE_MS = 30_000;

const RunnerResult = Schema.Struct({
  files: Schema.Array(Schema.Struct({ name: Schema.String, path: Schema.String })),
  consoleErrors: Schema.Array(Schema.String),
  finalUrl: Schema.String,
});

const recoveryForFailure = (stderr: string) => {
  if (stderr.includes("ERR_CONNECTION_REFUSED")) {
    return "Nothing listens on that port; check the app command output and retry.";
  }
  if (stderr.includes("Timeout")) {
    return "Raise timeoutMs or wait for the server to finish starting.";
  }
  if (/locator|selector/u.test(stderr)) {
    return "Check the selector with a fuller-page screenshot first.";
  }

  return "Read the error and adjust the steps.";
};

const screenshotFailed = (stderr: string) =>
  new CodingActionableError({
    code: "SCREENSHOT_FAILED",
    message: "The browser could not complete the capture.",
    context: redactSecrets(stderr.slice(-STDERR_CONTEXT_LIMIT)),
    suggestedRecovery: recoveryForFailure(stderr),
  });

interface ScreenshotTargetOptions {
  readonly input: Tool.Parameters<typeof CaptureScreenshot>;
  readonly sandboxId: string;
}

const screenshotTarget = Effect.fn("ai.screenshotTarget")(function* ({
  input,
  sandboxId,
}: ScreenshotTargetOptions) {
  const db = yield* PrismaService;

  const selection = yield* screenshotTargetSelection(input);
  if (selection.kind === "url") return selection.url;

  const preview = yield* db.memberAgentConversationCodingPreview
    .findFirst({ where: { id: selection.previewId, sandboxId } })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(preview, {
    onNone: () =>
      Effect.fail(
        new CodingActionableError({
          code: "PREVIEW_NOT_FOUND",
          message: "This conversation has no preview with that ID.",
          suggestedRecovery: "Call ListPreviews and pass a preview ID it returns.",
        }),
      ),
    onSome: (row) => Effect.succeed(`${row.protocol}://127.0.0.1:${row.port}${input.path}`),
  });
});

export const CaptureScreenshotLive = Effect.fn("ai.CaptureScreenshotLive")(function* (
  input: Tool.Parameters<typeof CaptureScreenshot>,
) {
  const workspace = yield* CodingWorkspace;

  const lease = yield* workspace.sandbox();
  const targetUrl = yield* screenshotTarget({ input, sandboxId: lease.row.id });
  const storageStatePath =
    input.storageStatePath === undefined
      ? undefined
      : yield* workspace.filePath({ path: input.storageStatePath }).pipe(
          Effect.tap(regularFileSize),
          Effect.map((located) => located.absolute),
        );
  const outputDir = `/tmp/reintersect-shots-${createId()}`;
  const specPath = `${outputDir}-spec.json`;
  const spec = yield* compileScreenshotPlan({
    input,
    targetUrl,
    outputDir,
    playwright: lease.image.playwright,
    storageStatePath,
  });

  return yield* Effect.gen(function* () {
    yield* lease.wrapper.writeFile({ path: specPath, content: JSON.stringify(spec) });
    const run = yield* lease.wrapper.runCommand({
      command: "node",
      args: [lease.image.runtime.screenshotRunner, specPath],
      cwd: "/tmp",
      environment: { PLAYWRIGHT_BROWSERS_PATH: lease.image.playwright.browsersPath },
      timeoutMs: spec.timeoutMs + RUNNER_GRACE_MS,
    });
    if (run.exitCode !== 0) return yield* screenshotFailed(run.stderr);

    const captured = yield* lease.wrapper
      .readFile({ path: `${outputDir}/result.json` })
      .pipe(Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(RunnerResult))));
    const published = yield* publishSandboxFiles(captured.files.map((file) => file.path));

    return {
      files: published.files.map((file, position) => ({
        name: captured.files[position]?.name ?? "screenshot",
        ...file,
      })),
      consoleErrors: captured.consoleErrors,
      finalUrl: captured.finalUrl,
    };
  }).pipe(
    Effect.ensuring(
      lease.wrapper
        .executeCommand({
          command: `rm -rf -- ${shellQuote(outputDir)} ${shellQuote(specPath)}`,
        })
        .pipe(Effect.ignore),
    ),
  );
});
