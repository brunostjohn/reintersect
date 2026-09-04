import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { CodingWorkspaceAttachments } from "./codingWorkspaceAttachments";

const sandboxRecorder = () => {
  const calls: Array<{
    readonly args?: ReadonlyArray<string>;
    readonly command: string;
    readonly environment?: Readonly<Record<string, string>>;
    readonly sudo?: boolean;
  }> = [];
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
    executeCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      return result(0);
    },
    runCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      if (options.command !== "mountpoint") return result(0);

      const mountpointChecks = calls.filter(({ command }) => command === "mountpoint").length;
      return result(mountpointChecks === 1 ? 1 : 0);
    },
    startCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      return Effect.succeed(mountCommand);
    },
    getCommand: () => Effect.succeed(mountCommand),
  } as unknown as VercelSandboxInstance;
  return { calls, sandbox };
};

describe("coding workspace attachment mount", () => {
  it.effect("mounts the conversation read-only with direct development credentials", () => {
    const { calls, sandbox } = sandboxRecorder();
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "development"],
        ["APP_STAGE", "dev"],
        ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
        ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachments-dev"],
        ["AGENT_ATTACHMENTS_R2_READ_ACCESS_KEY_ID", "read-access"],
        ["AGENT_ATTACHMENTS_R2_READ_SECRET_ACCESS_KEY", "read-secret"],
      ]),
    );

    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      yield* attachments.mount({
        conversationId: "conversation-1",
        organizationId: "org-1",
        sandbox,
      });

      const mount = calls.find(({ command }) => command === "mount-s3");

      expect(mount?.args).toContain("org-1/conversation-1/");
      expect(mount?.args).toContain("--read-only");
      expect(mount?.args).toContain("--allow-other");
      expect(mount?.args).not.toContain("--no-sign-request");
      expect(mount?.sudo).toBe(true);
      expect(mount?.environment).toEqual({
        AWS_ACCESS_KEY_ID: "read-access",
        AWS_REGION: "auto",
        AWS_SECRET_ACCESS_KEY: "read-secret",
      });
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider),
    );
  });

  it.effect("uses unsigned proxy authentication without exposing credentials in staging", () => {
    const { calls, sandbox } = sandboxRecorder();
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "production"],
        ["APP_STAGE", "dev"],
        ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
        ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachments-staging"],
      ]),
    );

    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      yield* attachments.mount({
        conversationId: "conversation-1",
        organizationId: "org-1",
        sandbox,
      });

      const mount = calls.find(({ command }) => command === "mount-s3");

      expect(mount?.args).toContain("--no-sign-request");
      expect(mount?.args).toContain("--force-path-style");
      expect(mount?.environment).toBeUndefined();
      expect(mount?.sudo).toBe(true);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider),
    );
  });

  it.effect("uses unsigned proxy authentication through a local tunnel", () => {
    const { calls, sandbox } = sandboxRecorder();
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "development"],
        ["APP_STAGE", "local-dev"],
        ["CODING_SANDBOX_STORAGE_PROXY_URL", "https://example.ngrok.app/coding-cache-proxy"],
        ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
        ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachments-dev"],
      ]),
    );

    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      yield* attachments.mount({
        conversationId: "conversation-1",
        organizationId: "org-1",
        sandbox,
      });

      const mount = calls.find(({ command }) => command === "mount-s3");

      expect(mount?.args).toContain("--no-sign-request");
      expect(mount?.environment).toBeUndefined();
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider),
    );
  });

  it.effect("returns a bounded redacted mount diagnostic", () => {
    const mountCommand = {
      id: "mount-s3",
      status: "finished",
      getLogs: Effect.succeed({
        output: `mount failed ${"x".repeat(5000)} secret=read-secret`,
        stderr: `mount failed ${"x".repeat(5000)} secret=read-secret`,
        stdout: "",
      }),
      stop: Effect.void,
      transferToBackground: Effect.void,
    };
    const sandbox = {
      executeCommand: () =>
        Effect.succeed({ commandId: "installed", exitCode: 0, output: "", stderr: "", stdout: "" }),
      runCommand: ({ command }: { readonly command: string }) =>
        Effect.succeed({
          commandId: command,
          exitCode: command === "mountpoint" ? 1 : 0,
          output: "",
          stderr: "",
          stdout: "",
        }),
      startCommand: () => Effect.succeed(mountCommand),
      getCommand: () => Effect.succeed(mountCommand),
    } as unknown as VercelSandboxInstance;
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "development"],
        ["APP_STAGE", "dev"],
        ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
        ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachments-dev"],
        ["AGENT_ATTACHMENTS_R2_READ_ACCESS_KEY_ID", "read-access"],
        ["AGENT_ATTACHMENTS_R2_READ_SECRET_ACCESS_KEY", "read-secret"],
      ]),
    );

    return Effect.gen(function* () {
      const attachments = yield* CodingWorkspaceAttachments;
      const error = yield* attachments
        .mount({ conversationId: "conversation-1", organizationId: "org-1", sandbox })
        .pipe(Effect.flip);

      expect(error.message).toContain("Attachment storage could not be mounted:");
      expect(error.message).toContain("[Redacted]");
      expect(error.message).not.toContain("read-secret");
      expect(error.message.length).toBeLessThanOrEqual(4050);
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider),
    );
  });
});
