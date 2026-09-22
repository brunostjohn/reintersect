import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Sandbox } from "@vercel/sandbox";
import { Config, Duration, Effect, Option, Redacted, Schedule, Schema } from "effect";

const IMAGE_NOT_READY_CODE = "image_not_ready";
const STATE_DIR = "/reintersect/sandbox/.reintersect";
const WORKSPACE_DIR = "/reintersect/sandbox";
const MANIFEST_PATH = "/etc/reintersect/image.json";
const SANDBOX_TIMEOUT = Duration.minutes(10);

export class SandboxSmokeError extends Schema.TaggedError("SandboxSmokeError")(
  "SandboxSmokeError",
  { message: Schema.String },
) {}

class SandboxImageNotReady extends Schema.TaggedError("SandboxImageNotReady")(
  "SandboxImageNotReady",
  {},
) {}

const MANIFEST_HASH_SCHEMA = Schema.parseJson(Schema.Struct({ manifestHash: Schema.String }));

const SMOKE_CONFIG = Config.all({
  expectedManifestHash: Config.nonEmptyString("EXPECTED_MANIFEST_HASH"),
  image: Config.nonEmptyString("CODING_SANDBOX_IMAGE"),
  projectId: Config.nonEmptyString("VERCEL_SANDBOX_PROJECT_ID"),
  teamId: Config.nonEmptyString("VERCEL_TEAM_ID"),
  timeoutMs: Config.integer("SMOKE_TIMEOUT_MS"),
  token: Config.redacted(Config.nonEmptyString("VERCEL_TOKEN")),
});

const errorCode = (error) =>
  [error.json?.code, error.json?.error?.code, error.code].find(
    (candidate) => typeof candidate === "string",
  );

export const isImageNotReady = (error) => {
  if (error === null || typeof error !== "object") return false;
  const status = error.response?.status ?? error.status;
  if (errorCode(error) === IMAGE_NOT_READY_CODE)
    return typeof status !== "number" || (status >= 400 && status < 500);
  return typeof error.message === "string" && error.message.includes(IMAGE_NOT_READY_CODE);
};

export const decodeManifestHash = (text) =>
  Option.map(Schema.decodeOption(MANIFEST_HASH_SCHEMA)(text), (value) => value.manifestHash);

export const probeScript = (probe) =>
  `set -eu; mkdir -p ${STATE_DIR}; printf '%s' ${JSON.stringify(probe)} > ${STATE_DIR}/smoke-probe`;

export const persistenceScript = `set -eu; pwd; cat ${STATE_DIR}/smoke-probe`;

export const persistenceMatches = ({ expectedProbe, output }) => {
  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines[0] === WORKSPACE_DIR && lines.at(-1) === expectedProbe;
};

const messageOf = (error) =>
  error instanceof Error ? error.message : `Unexpected sandbox failure: ${String(error)}`;

const createSandbox = Effect.fn("sandbox.create")(function* ({
  image,
  projectId,
  teamId,
  timeoutMs,
  token,
}) {
  const attempt = Effect.tryPromise({
    try: (signal) =>
      Sandbox.create({
        image,
        networkPolicy: "allow-all",
        projectId,
        resources: { vcpus: 2 },
        signal,
        teamId,
        timeout: Duration.toMillis(SANDBOX_TIMEOUT),
        token: Redacted.value(token),
      }),
    catch: (error) =>
      isImageNotReady(error)
        ? new SandboxImageNotReady()
        : new SandboxSmokeError({ message: `Unable to create the sandbox: ${messageOf(error)}` }),
  });

  return yield* attempt.pipe(
    Effect.tapErrorTag("SandboxImageNotReady", () =>
      Effect.sync(() =>
        process.stdout.write(
          `--- ${new Date().toISOString()} image not ready in the registry, retrying\n`,
        ),
      ),
    ),
    Effect.retry({
      while: (error) => error._tag === "SandboxImageNotReady",
      schedule: Schedule.spaced("20 seconds").pipe(
        Schedule.jittered,
        Schedule.upTo(Duration.millis(timeoutMs)),
      ),
    }),
    Effect.catchTag("SandboxImageNotReady", () =>
      Effect.fail(
        new SandboxSmokeError({
          message: "Timed out waiting for the sandbox image to report Ready.",
        }),
      ),
    ),
  );
});

const runStep = Effect.fn("sandbox.runStep")(function* (sandbox, label, script) {
  const finished = yield* Effect.tryPromise({
    try: () => sandbox.runCommand("bash", ["-lc", script]),
    catch: (error) =>
      new SandboxSmokeError({ message: `${label} could not run: ${messageOf(error)}` }),
  });
  const stdout = yield* Effect.tryPromise({
    try: () => finished.stdout(),
    catch: (error) =>
      new SandboxSmokeError({ message: `${label} output was unreadable: ${messageOf(error)}` }),
  });
  const stderr = yield* Effect.tryPromise({
    try: () => finished.stderr(),
    catch: () => new SandboxSmokeError({ message: `${label} error output was unreadable.` }),
  });

  yield* Effect.sync(() => {
    process.stdout.write(`--- ${label}\n${stdout}`);
    if (stderr.length > 0) process.stderr.write(stderr);
  });
  if (finished.exitCode !== 0)
    return yield* new SandboxSmokeError({
      message: `${label} exited with code ${finished.exitCode}.`,
    });
  return stdout;
});

const acquireSandbox = (config) =>
  Effect.acquireRelease(createSandbox(config), (sandbox) =>
    Effect.tryPromise({ try: () => sandbox.delete(), catch: (error) => error }).pipe(Effect.ignore),
  );

const resumeSandbox = Effect.fn("sandbox.resume")(function* (sandbox, config) {
  yield* Effect.tryPromise({
    try: () => sandbox.stop(),
    catch: (error) =>
      new SandboxSmokeError({ message: `Unable to stop the sandbox: ${messageOf(error)}` }),
  });
  return yield* Effect.tryPromise({
    try: () =>
      Sandbox.get({
        name: sandbox.name,
        projectId: config.projectId,
        resume: true,
        teamId: config.teamId,
        token: Redacted.value(config.token),
      }),
    catch: (error) =>
      new SandboxSmokeError({ message: `Unable to resume the sandbox: ${messageOf(error)}` }),
  });
});

export const runSmoke = Effect.fn("sandbox.smoke")(function* (config) {
  const sandbox = yield* acquireSandbox(config);

  yield* runStep(
    sandbox,
    "boot and verify",
    "/opt/reintersect/boot.sh && /opt/reintersect/verify.sh --soft-mdns",
  );
  const manifest = yield* runStep(sandbox, "image manifest", `cat ${MANIFEST_PATH}`);
  const manifestHash = yield* decodeManifestHash(manifest).pipe(
    Effect.mapError(
      () => new SandboxSmokeError({ message: "The sandbox manifest was not readable JSON." }),
    ),
  );
  if (manifestHash !== config.expectedManifestHash)
    return yield* new SandboxSmokeError({
      message: `The sandbox reported manifest hash ${manifestHash}, expected ${config.expectedManifestHash}.`,
    });

  const probe = randomUUID();
  yield* runStep(sandbox, "persistence probe", probeScript(probe));
  const resumed = yield* resumeSandbox(sandbox, config);
  const persistence = yield* runStep(resumed, "persistence after resume", persistenceScript);
  if (!persistenceMatches({ expectedProbe: probe, output: persistence }))
    return yield* new SandboxSmokeError({
      message: "The resumed sandbox lost its workspace directory or its persisted probe file.",
    });

  return { imageRef: config.image, manifestHash };
});

export const runCli = Effect.gen(function* () {
  const config = yield* SMOKE_CONFIG.pipe(
    Effect.mapError((error) => new SandboxSmokeError({ message: error.message })),
  );

  return yield* Effect.scoped(runSmoke(config));
});

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  await runCli.pipe(
    Effect.catchAll((error) =>
      Effect.sync(() => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      }),
    ),
    Effect.runPromise,
  );
}
