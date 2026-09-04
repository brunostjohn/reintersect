import type {
  VercelSandboxCommandResult,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Schema } from "effect";

const MOUNT_S3_PACKAGE_URL =
  "https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb";
const MOUNT_S3_PACKAGE_PATH = "/tmp/mount-s3.deb";
const MOUNT_TIMEOUT_MS = 120_000;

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

interface MountS3Options {
  readonly args: ReadonlyArray<string>;
  readonly bucket: string;
  readonly endpoint: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly mountPath: string;
  readonly prefix: string;
  readonly sandbox: VercelSandboxInstance;
  readonly unsigned: boolean;
}

export const mountS3 = Effect.fn("codingWorkspace.mountS3")(function* (options: MountS3Options) {
  const installed = yield* options.sandbox
    .executeCommand({ command: "command -v mount-s3 >/dev/null 2>&1" })
    .pipe(Effect.mapError((error) => new CodingWorkspaceMountS3Error({ output: error.message })));

  if (installed.exitCode !== 0) {
    yield* commandResult(
      options.sandbox.runCommand({
        args: ["--fail", "--location", "--output", MOUNT_S3_PACKAGE_PATH, MOUNT_S3_PACKAGE_URL],
        command: "curl",
        timeoutMs: MOUNT_TIMEOUT_MS,
      }),
    );
    yield* commandResult(
      options.sandbox.runCommand({
        args: ["update"],
        command: "apt-get",
        sudo: true,
        timeoutMs: MOUNT_TIMEOUT_MS,
      }),
    );
    yield* commandResult(
      options.sandbox.runCommand({
        args: ["install", "-y", MOUNT_S3_PACKAGE_PATH],
        command: "apt-get",
        sudo: true,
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
  if (mounted.exitCode === 0) return;

  yield* commandResult(
    options.sandbox.runCommand({
      args: [
        options.bucket,
        options.mountPath,
        "--prefix",
        options.prefix,
        "--endpoint-url",
        options.endpoint,
        "--allow-other",
        "--force-path-style",
        ...(options.unsigned ? ["--no-sign-request"] : []),
        ...options.args,
      ],
      command: "mount-s3",
      environment: options.environment,
      sudo: true,
      timeoutMs: MOUNT_TIMEOUT_MS,
    }),
  );
  yield* commandResult(
    options.sandbox.runCommand({
      args: ["-q", "--", options.mountPath],
      command: "mountpoint",
    }),
  );
});
