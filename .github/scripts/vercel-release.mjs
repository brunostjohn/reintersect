import { execFileSync } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Array, Effect, Option, pipe, Schema } from "effect";

const APPS = {
  dashboard: true,
  landing: true,
  memo: true,
  shared: true,
};
const ENVIRONMENTS = {
  production: { buildFlag: "--prod", deployFlag: "--prod" },
  staging: {
    buildFlag: "--target=staging",
    deployFlag: "--target=staging",
  },
};
const VERCEL_CLI_PACKAGE = "vercel@59.1.4";
const VERCEL_OUTPUT_PATH = ".vercel/output";

export class VercelReleaseError extends Schema.TaggedError("VercelReleaseError")(
  "VercelReleaseError",
  { message: Schema.String },
) {}

const fail = (message) => Effect.fail(new VercelReleaseError({ message }));

const requireValue = (value, name) =>
  typeof value === "string" && value.length > 0
    ? Effect.succeed(value)
    : fail(`${name} is required.`);

const releaseOptions = Effect.fn("vercel.releaseOptions")(function* ({
  app,
  environment,
  releaseSha,
}) {
  if (APPS[app] !== true)
    return yield* fail("VERCEL_APP must be dashboard, landing, memo, or shared.");
  const target = ENVIRONMENTS[environment];
  if (target === undefined) return yield* fail("VERCEL_ENVIRONMENT must be staging or production.");
  if (!/^[0-9a-f]{40}$/u.test(releaseSha))
    return yield* fail("RELEASE_SHA must be a full Git SHA.");
  return { cwd: ".", target };
});

const providerEnv = Effect.fn("vercel.providerEnv")(function* ({ app, env }) {
  yield* requireValue(env.VERCEL_TOKEN, "VERCEL_TOKEN");
  const orgId = yield* requireValue(env.VERCEL_ORG_ID ?? env.VERCEL_TEAM_ID, "VERCEL_ORG_ID");
  return { ...env, VERCEL_ORG_ID: orgId, VERCEL_PROJECT_ID: app };
});

const assertHead = Effect.fn("vercel.assertHead")(function* ({ cwd, head, releaseSha }) {
  const checkedOutSha = yield* head({ cwd });
  if (checkedOutSha.trim() !== releaseSha)
    return yield* fail("RELEASE_SHA must match the checked-out commit.");
});

export const createVercelBuildCommands = Effect.fn("vercel.createBuildCommands")(function* ({
  app,
  environment,
  releaseSha,
}) {
  const { cwd, target } = yield* releaseOptions({ app, environment, releaseSha });
  return {
    commands: [
      ["project", "inspect", app, "--non-interactive"],
      ["pull", "--yes", `--environment=${environment}`],
      ["build", target.buildFlag],
    ],
    cwd,
  };
});

export const createVercelDeployCommand = Effect.fn("vercel.createDeployCommand")(function* ({
  app,
  dryRun = false,
  environment,
  releaseSha,
}) {
  const { cwd, target } = yield* releaseOptions({ app, environment, releaseSha });
  const dryRunArgs = dryRun ? ["--dry"] : [];
  const waitArgs = dryRun ? [] : ["--no-wait"];
  return {
    args: [
      "deploy",
      "--yes",
      "--prebuilt",
      "--archive=tgz",
      target.deployFlag,
      ...waitArgs,
      "--meta",
      `releaseSha=${releaseSha}`,
      ...dryRunArgs,
    ],
    cwd,
  };
});

const runCommand = Effect.fn("vercel.runCommand")(({ args, cwd, env, stdout = "pipe" }) =>
  Effect.try({
    try: () =>
      execFileSync("pnpm", ["dlx", VERCEL_CLI_PACKAGE, ...args], {
        cwd,
        encoding: "utf8",
        env,
        maxBuffer: 10 * 1024 * 1024,
        stdio: ["ignore", stdout, "inherit"],
      }),
    catch: () => new VercelReleaseError({ message: `Vercel ${args[0]} failed.` }),
  }),
);

const readHead = Effect.fn("vercel.readHead")(({ cwd }) =>
  Effect.try({
    try: () =>
      execFileSync("git", ["rev-parse", "HEAD"], {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    catch: () => new VercelReleaseError({ message: "Unable to read the checked-out commit." }),
  }),
);

export const buildVercelApp = Effect.fn("vercel.buildApp")(function* ({
  app,
  env = process.env,
  environment,
  head = readHead,
  releaseSha,
  run = runCommand,
}) {
  const { commands, cwd } = yield* createVercelBuildCommands({ app, environment, releaseSha });
  const { args: dryRunArgs } = yield* createVercelDeployCommand({
    app,
    dryRun: true,
    environment,
    releaseSha,
  });
  const normalizedEnv = yield* providerEnv({ app, env });
  yield* assertHead({ cwd, head, releaseSha });
  yield* Effect.forEach(commands, (args) => run({ args, cwd, env: normalizedEnv }), {
    discard: true,
  });
  yield* run({ args: dryRunArgs, cwd, env: normalizedEnv, stdout: "ignore" });
  return { app, artifactPath: VERCEL_OUTPUT_PATH, environment, releaseSha };
});

export const deployVercelApp = Effect.fn("vercel.deployApp")(function* ({
  app,
  env = process.env,
  environment,
  head = readHead,
  releaseSha,
  run = runCommand,
}) {
  const { args, cwd } = yield* createVercelDeployCommand({ app, environment, releaseSha });
  const normalizedEnv = yield* providerEnv({ app, env });
  yield* assertHead({ cwd, head, releaseSha });
  const output = yield* run({ args, cwd, env: normalizedEnv });
  const deploymentUrl = pipe(
    output.split(/\r?\n/u),
    Array.map((line) => line.trim()),
    Array.findLast((line) => /^https:\/\//u.test(line)),
  );
  const url = yield* Option.match(deploymentUrl, {
    onNone: () => fail("Vercel did not return a deployment URL."),
    onSome: Effect.succeed,
  });
  return { app, deploymentUrl: url, environment, releaseSha };
});

const writeOutputs = Effect.fn("vercel.writeOutputs")((result, outputPath) => {
  const content =
    "artifactPath" in result
      ? `artifact_path=${result.artifactPath}\n`
      : `deployment_url=${result.deploymentUrl}\n`;
  if (outputPath === undefined || outputPath.length === 0)
    return Effect.sync(() => process.stdout.write(content));
  return Effect.tryPromise({
    try: () => appendFile(outputPath, content),
    catch: () => new VercelReleaseError({ message: "Unable to write GitHub Actions outputs." }),
  });
});

export const runCli = Effect.fn("vercel.runCli")(function* ({ env = process.env } = {}) {
  const options = {
    app: yield* requireValue(env.VERCEL_APP, "VERCEL_APP"),
    env,
    environment: yield* requireValue(env.VERCEL_ENVIRONMENT, "VERCEL_ENVIRONMENT"),
    releaseSha: yield* requireValue(env.RELEASE_SHA, "RELEASE_SHA"),
  };
  const phase = yield* requireValue(env.VERCEL_PHASE, "VERCEL_PHASE");
  const release = { build: buildVercelApp, deploy: deployVercelApp }[phase];
  if (release === undefined) return yield* fail("VERCEL_PHASE must be build or deploy.");
  const result = yield* release(options);
  yield* writeOutputs(result, env.GITHUB_OUTPUT);
  return result;
});

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  await runCli().pipe(
    Effect.catchAll((error) =>
      Effect.sync(() => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      }),
    ),
    Effect.runPromise,
  );
}
