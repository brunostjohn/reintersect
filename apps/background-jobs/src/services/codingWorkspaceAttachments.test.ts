import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, TestClock } from "effect";
import {
  ATTACHMENT_CREDENTIAL_PATH,
  ATTACHMENT_PROFILE_PATH,
} from "./codingWorkspaceAttachmentCredentials";
import { CodingWorkspaceAttachments } from "./codingWorkspaceAttachments";

interface RecordedCommand {
  readonly args?: ReadonlyArray<string>;
  readonly command: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly sudo?: boolean;
}

interface RecordedFile {
  readonly path: string;
  readonly content: string;
  readonly mode?: number;
}

const sandboxRecorder = () => {
  const calls: RecordedCommand[] = [];
  const files: RecordedFile[] = [];
  const deleted: string[] = [];
  const result = (exitCode: number) =>
    Effect.succeed({
      commandId: `command-${calls.length}`,
      exitCode,
      output: "",
      stderr: "",
      stdout: "",
    });
  const mountCommand = {
    id: "mount-s3",
    status: "running",
    getLogs: Effect.succeed({ output: "", stderr: "", stdout: "" }),
    stop: Effect.void,
    transferToBackground: Effect.void,
  };
  const sandbox = {
    executeCommand: (options: RecordedCommand) => {
      calls.push(options);
      return result(0);
    },
    writeFiles: (written: RecordedFile[]) =>
      Effect.sync(() => {
        files.push(...written);
      }),
    deleteFile: ({ path }: { readonly path: string }) =>
      Effect.sync(() => {
        deleted.push(path);
      }),
    runCommand: (options: RecordedCommand) => {
      calls.push(options);
      if (options.command !== "mountpoint") return result(0);

      return result(calls.filter(({ command }) => command === "mountpoint").length === 1 ? 1 : 0);
    },
    startCommand: (options: RecordedCommand) => {
      calls.push(options);
      return Effect.succeed(mountCommand);
    },
    getCommand: () => Effect.succeed(mountCommand),
  } as unknown as VercelSandboxInstance;
  return { calls, deleted, files, sandbox };
};

const provider = (appEnv: string, appStage: string, secret = "read-secret") =>
  ConfigProvider.fromMap(
    new Map([
      ["APP_ENV", appEnv],
      ["APP_STAGE", appStage],
      ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
      ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachments"],
      ["AGENT_ATTACHMENTS_R2_READ_ACCESS_KEY_ID", "read-access"],
      ["AGENT_ATTACHMENTS_R2_READ_SECRET_ACCESS_KEY", secret],
    ]),
  );

const scope = { conversationId: "conversation-1", organizationId: "org-1" };

describe("coding workspace attachment mount", () => {
  it.effect("mounts read-only with a scoped credential process in development and production", () =>
    Effect.forEach(
      [
        ["development", "local-dev"],
        ["production", "staging"],
      ] as const,
      ([appEnv, appStage]) => {
        const { calls, deleted, files, sandbox } = sandboxRecorder();
        return Effect.gen(function* () {
          const attachments = yield* CodingWorkspaceAttachments;
          yield* attachments.mount({ ...scope, sandbox });
          const mount = calls.find(({ command }) => command === "mount-s3");
          const credential = files.find(({ path }) =>
            path.startsWith(`${ATTACHMENT_CREDENTIAL_PATH}.`),
          );

          expect(mount?.args).toEqual(
            expect.arrayContaining([
              "org-1/conversation-1/",
              "--read-only",
              "--profile",
              "reintersect-attachments",
            ]),
          );
          expect(mount?.args).not.toContain("--no-sign-request");
          expect(mount?.environment).toEqual({
            AWS_CONFIG_FILE: ATTACHMENT_PROFILE_PATH,
            AWS_PROFILE: "reintersect-attachments",
          });
          expect(credential?.mode).toBe(0o600);
          expect(credential?.content).not.toContain("read-secret");
          expect(JSON.stringify(calls)).not.toContain("read-secret");
          expect(JSON.stringify(calls)).not.toContain("SessionToken");
          expect(calls.filter(({ command }) => command === "mkdir")).toEqual([]);
          expect(files.map(({ path }) => path)).toEqual([credential?.path]);
          expect(calls.find(({ command }) => command === "mv")?.args).toEqual([
            "-f",
            "--",
            credential?.path,
            ATTACHMENT_CREDENTIAL_PATH,
          ]);
          expect(deleted).toEqual(files.map(({ path }) => path));
        }).pipe(
          Effect.provide(CodingWorkspaceAttachments.Default),
          Effect.withConfigProvider(provider(appEnv, appStage)),
        );
      },
    ),
  );

  it.effect("atomically refreshes credentials on an existing mount without remounting", () => {
    const { calls, files, sandbox } = sandboxRecorder();
    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      yield* attachments.mount({ ...scope, sandbox });
      yield* TestClock.adjust("35 minutes");
      yield* attachments.mount({ ...scope, sandbox });
      const credentials = files.filter(({ path }) =>
        path.startsWith(`${ATTACHMENT_CREDENTIAL_PATH}.`),
      );

      expect(credentials).toHaveLength(2);
      expect(credentials[0]?.content).not.toBe(credentials[1]?.content);
      expect(credentials[0]?.path).not.toBe(credentials[1]?.path);
      expect(calls.filter(({ command }) => command === "mv")).toHaveLength(2);
      expect(calls.filter(({ command }) => command === "mount-s3")).toHaveLength(1);
      expect(calls.filter(({ command }) => command === "umount")).toHaveLength(0);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider("production", "dev")),
    );
  });

  it.effect("fails closed when worker credentials are missing", () => {
    const { calls, sandbox } = sandboxRecorder();
    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      const error = yield* attachments.mount({ ...scope, sandbox }).pipe(Effect.flip);

      expect(error.message).toContain("worker's read-only R2 credentials");
      expect(calls).toHaveLength(0);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider("production", "dev", "")),
    );
  });

  it.effect("sanitizes credential upload failures and cleans up the temporary file", () => {
    const { sandbox, deleted } = sandboxRecorder();
    const failedSandbox = {
      ...sandbox,
      writeFiles: () => Effect.fail({ message: "read-secret SessionToken=private" }),
    } as unknown as VercelSandboxInstance;
    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      const error = yield* attachments
        .mount({ ...scope, sandbox: failedSandbox })
        .pipe(Effect.flip);

      expect(error.message).toBe("Attachment storage credentials could not be refreshed.");
      expect(deleted).toHaveLength(1);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider("production", "dev")),
    );
  });
  it.effect("redacts temporary and parent secrets from bounded mount diagnostics", () => {
    const { sandbox, files } = sandboxRecorder();
    const failedSandbox = {
      ...sandbox,
      runCommand: (options: RecordedCommand) =>
        options.command !== "mountpoint"
          ? sandbox.runCommand(options)
          : Effect.suspend(() => {
              const credential = files.find(({ path }) =>
                path.startsWith(`${ATTACHMENT_CREDENTIAL_PATH}.`),
              );
              const temporary = JSON.parse(credential?.content ?? "{}");
              return Effect.fail({
                message: `${"x".repeat(5000)} read-secret ${temporary.SecretAccessKey} ${temporary.SessionToken}`,
              });
            }),
    } as unknown as VercelSandboxInstance;
    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      const error = yield* attachments
        .mount({ ...scope, sandbox: failedSandbox })
        .pipe(Effect.flip);
      const credential = files.find(({ path }) =>
        path.startsWith(`${ATTACHMENT_CREDENTIAL_PATH}.`),
      );
      const temporary = JSON.parse(credential?.content ?? "{}");

      expect(error.message).toContain("[Redacted]");
      expect(error.message).not.toContain("read-secret");
      expect(error.message).not.toContain(temporary.SecretAccessKey);
      expect(error.message).not.toContain(temporary.SessionToken);
      expect(error.message.length).toBeLessThanOrEqual(4050);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider("production", "dev")),
    );
  });
});
