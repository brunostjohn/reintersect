import type {
  VercelSandboxCommand,
  VercelSandboxCommandResult,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Duration, Effect, Option, Schedule, Schema } from "effect";
import { shellQuote } from "./codingWorkspaceHelpers";
import { withSystemPackageLock } from "./codingWorkspaceProvisioning";

const MOUNT_S3_PACKAGE_URL =
  "https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb";
const MOUNT_S3_PACKAGE_PATH = "/tmp/mount-s3.deb";
const MOUNT_TIMEOUT_MS = 120_000;
const MOUNT_READY_INTERVAL = Duration.millis(500);

export class CodingWorkspaceMountS3Error extends Schema.TaggedError<CodingWorkspaceMountS3Error>()(
  "CodingWorkspaceMountS3Error",
  { output: Schema.String },
) {}

const commandResult = <E extends { readonly message: string }>(
  effect: Effect.Effect<VercelSandboxCommandResult, E>,
) =>
  effect.pipe(
    Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })),
    Effect.flatMap((result) =>
      result.exitCode === 0
        ? Effect.succeed(result)
        : Effect.fail(new CodingWorkspaceMountS3Error({ output: result.stderr })),
    ),
  );

const commandLogs = (command: VercelSandboxCommand) =>
  command.getLogs.pipe(
    Effect.map((logs) => logs.output),
    Effect.orElseSucceed(() => "Mountpoint exited without readable diagnostics."),
  );

interface WaitForMountOptions {
  readonly command: VercelSandboxCommand;
  readonly mountPath: string;
  readonly sandbox: VercelSandboxInstance;
}

const waitForMount = Effect.fn("codingWorkspace.waitForMount")(function* (
  options: WaitForMountOptions,
) {
  const probe = Effect.gen(function* () {
    const mounted = yield* options.sandbox
      .runCommand({ args: ["-q", "--", options.mountPath], command: "mountpoint" })
      .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));
    if (mounted.exitCode === 0) return true;

    const current = yield* options.sandbox
      .getCommand(options.command.id)
      .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));
    if (current.status === "running") return false;

    const output = yield* commandLogs(current);
    return yield* new CodingWorkspaceMountS3Error({ output });
  });
  const ready = yield* probe.pipe(
    Effect.repeat({ schedule: Schedule.spaced(MOUNT_READY_INTERVAL), until: Boolean }),
    Effect.timeoutOption(MOUNT_TIMEOUT_MS),
  );
  if (Option.isSome(ready)) return;

  const output = yield* commandLogs(options.command);
  return yield* new CodingWorkspaceMountS3Error({
    output: output === "" ? "Mountpoint did not become ready within 120 seconds." : output,
  });
});

interface MountS3Options {
  readonly args: ReadonlyArray<string>;
  readonly bucket: string;
  readonly endpoint: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly mountPath: string;
  readonly prefix: string;
  readonly profile: string;
  readonly sandbox: VercelSandboxInstance;
}

export const mountS3 = Effect.fn("codingWorkspace.mountS3")(function* (options: MountS3Options) {
  const installed = yield* options.sandbox
    .executeCommand({ command: "command -v mount-s3 >/dev/null 2>&1" })
    .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));

  if (installed.exitCode !== 0) {
    yield* commandResult(
      options.sandbox.runCommand({
        args: [
          "-ec",
          withSystemPackageLock(
            [
              "if command -v mount-s3 >/dev/null 2>&1; then exit 0; fi",
              `curl --fail --location --output ${shellQuote(MOUNT_S3_PACKAGE_PATH)} ${shellQuote(MOUNT_S3_PACKAGE_URL)}`,
              "apt-get update",
              `env DEBIAN_FRONTEND=noninteractive apt-get install -y -- ${shellQuote(MOUNT_S3_PACKAGE_PATH)}`,
            ].join("\n"),
          ),
        ],
        command: "sh",
        timeoutMs: MOUNT_TIMEOUT_MS,
      }),
    );
  }

  yield* commandResult(
    options.sandbox.runCommand({
      args: ["-p", options.mountPath],
      command: "mkdir",
      sudo: true,
    }),
  );

  const mounted = yield* options.sandbox
    .runCommand({ args: ["-q", "--", options.mountPath], command: "mountpoint" })
    .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));
  if (mounted.exitCode === 0) {
    const existing = yield* options.sandbox
      .runCommand({
        command: "python3",
        args: [
          "-c",
          `import os, sys
mount_path, bucket, prefix, endpoint, profile = sys.argv[1:]
for pid in os.listdir("/proc"):
    if not pid.isdigit():
        continue
    try:
        with open("/proc/" + pid + "/cmdline", "rb") as command:
            args = command.read().decode().strip("\\x00").split("\\x00")
    except (FileNotFoundError, PermissionError, ProcessLookupError):
        continue
    if not args or os.path.basename(args[0]) != "mount-s3" or args[1:3] != [bucket, mount_path]:
        continue
    def option(name):
        return args[args.index(name) + 1] if name in args and args.index(name) + 1 < len(args) else None
    if option("--prefix") != prefix or option("--endpoint-url") != endpoint:
        sys.exit(20)
    if option("--profile") == profile and "--no-sign-request" not in args:
        sys.exit(0)
    sys.exit(20)
sys.exit(20)
`,
          options.mountPath,
          options.bucket,
          options.prefix,
          options.endpoint,
          options.profile,
        ],
        sudo: true,
      })
      .pipe(
        Effect.mapError(
          () =>
            new CodingWorkspaceMountS3Error({
              output: "Unable to identify existing attachment mount.",
            }),
        ),
      );
    if (existing.exitCode === 0) return;
    return yield* new CodingWorkspaceMountS3Error({
      output: "Existing attachment mount does not match the scoped credential profile.",
    });
  }

  yield* Effect.gen(function* () {
    const command = yield* options.sandbox
      .startCommand({
        args: [
          options.bucket,
          options.mountPath,
          "--prefix",
          options.prefix,
          "--endpoint-url",
          options.endpoint,
          "--region",
          "auto",
          "--allow-other",
          "--force-path-style",
          "--profile",
          options.profile,
          ...options.args,
          "--foreground",
        ],
        command: "mount-s3",
        environment: options.environment,
        sudo: true,
      })
      .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));
    yield* waitForMount({ command, mountPath: options.mountPath, sandbox: options.sandbox }).pipe(
      Effect.tapError(() => command.stop.pipe(Effect.ignore)),
    );
    yield* command.transferToBackground;
  }).pipe(Effect.scoped);
});
