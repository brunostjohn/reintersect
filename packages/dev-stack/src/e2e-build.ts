import { createHash } from "node:crypto";
import { FileSystem } from "@effect/platform";
import { Effect, Schema } from "effect";
import { readCommand, runCommand } from "#process";
import { type E2eApp, StackConfigurationError, type StackRuntime } from "#types";

const BuildMode = Schema.Literal("build", "prepare", "reuse");
const BuildArtifact = Schema.parseJson(
  Schema.Struct({ fingerprint: Schema.String.pipe(Schema.pattern(/^[a-f0-9]{64}$/)) }),
);

export const e2eBuildMode = Effect.fn("devStack.e2eBuildMode")(function* (
  runtime: StackRuntime,
  app: E2eApp,
) {
  const mode = yield* Schema.decodeUnknown(BuildMode)(
    runtime.environment.STACK_E2E_BUILD_MODE ?? "build",
  ).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new StackConfigurationError({ message: "Invalid E2E build mode" })),
    ),
  );
  if (
    mode !== "build" &&
    (app !== "dashboard" ||
      !runtime.environment.GITHUB_ACTIONS ||
      !runtime.environment.GITHUB_RUN_ID)
  ) {
    return yield* new StackConfigurationError({
      message: "E2E build artifacts require a dashboard GitHub Actions run",
    });
  }
  return mode;
});

interface E2eFrontendBuildOptions {
  readonly runtime: StackRuntime;
  readonly app: E2eApp;
  readonly args: readonly string[];
  readonly environment: Record<string, string | undefined>;
}

export const runE2eFrontendBuild = Effect.fn("devStack.runE2eFrontendBuild")(function* ({
  runtime,
  app,
  args,
  environment,
}: E2eFrontendBuildOptions) {
  const fs = yield* FileSystem.FileSystem;

  const mode = yield* e2eBuildMode(runtime, app);
  const build = runCommand({ command: "pnpm", args, cwd: runtime.cwd, environment });
  if (mode === "build") return yield* build;

  const head = yield* readCommand({
    command: "git",
    args: ["rev-parse", "HEAD"],
    cwd: runtime.cwd,
  });
  const inputs = Object.entries(environment)
    .filter(([name]) =>
      /^(PUBLIC_|VITE_|STACK_.*_(PORT|URL)$|APP_DEPLOYMENT_ENV$|NODE_ENV$|KIT_VERSION_NAME$|PWA_DEV$|PWA_PREVIEW$|VERCEL$|VITEST$|CI$|GITHUB_ACTIONS$|GITHUB_RUN_ID$)/.test(
        name,
      ),
    )
    .sort(([left], [right]) => left.localeCompare(right));
  const fingerprint = createHash("sha256").update(JSON.stringify({ head, inputs })).digest("hex");
  const directory = `${runtime.cwd}/apps/dashboard`;
  const metadata = `${directory}/.svelte-kit/e2e-build.json`;
  const validateOutputs = Effect.gen(function* () {
    const index = yield* fs.stat(`${directory}/build/index.html`);
    if (index.type !== "File" || index.size === 0n) {
      return yield* new StackConfigurationError({ message: "E2E frontend shell is missing" });
    }
    yield* Effect.forEach(["client", "server"], (output) =>
      fs.readDirectory(`${directory}/.svelte-kit/output/${output}`).pipe(
        Effect.filterOrFail(
          (entries) => entries.length > 0,
          () => new StackConfigurationError({ message: "E2E frontend output is empty" }),
        ),
      ),
    );
  });

  if (mode === "reuse") {
    const artifact = yield* fs.readFileString(metadata).pipe(
      Effect.flatMap(Schema.decodeUnknown(BuildArtifact)),
      Effect.catchTag("ParseError", () =>
        Effect.fail(
          new StackConfigurationError({ message: "Invalid E2E build artifact metadata" }),
        ),
      ),
    );
    if (artifact.fingerprint !== fingerprint) {
      return yield* new StackConfigurationError({
        message: "E2E build artifact does not match this revision, workflow run or environment",
      });
    }
    return yield* validateOutputs;
  }

  yield* fs.remove(metadata, { force: true });
  yield* build;
  yield* validateOutputs;
  yield* fs.writeFileString(metadata, JSON.stringify({ fingerprint }));
});
