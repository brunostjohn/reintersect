import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { CodingWorkspaceAttachments } from "./codingWorkspaceAttachments";

const sandboxRecorder = () => {
  const calls: Array<{
    readonly command: string;
    readonly environment?: Readonly<Record<string, string>>;
  }> = [];
  const sandbox = {
    executeCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      return Effect.succeed({
        commandId: "mount",
        exitCode: 0,
        output: "",
        stderr: "",
        stdout: "",
      });
    },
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

      expect(calls[0]?.command).toContain("--prefix 'org-1/conversation-1/'");
      expect(calls[0]?.command).toContain("--read-only");
      expect(calls[0]?.command).not.toContain("read-access");
      expect(calls[0]?.command).not.toContain("read-secret");
      expect(calls[0]?.environment).toEqual({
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

      expect(calls[0]?.command).toContain("--no-sign-request");
      expect(calls[0]?.environment).toBeUndefined();
    }).pipe(
      Effect.provide(CodingWorkspaceAttachments.Default),
      Effect.withConfigProvider(provider),
    );
  });

  it.effect("returns a bounded redacted mount diagnostic", () => {
    const sandbox = {
      executeCommand: () =>
        Effect.succeed({
          commandId: "mount",
          exitCode: 1,
          output: "",
          stderr: `mount failed ${"x".repeat(5000)} secret=read-secret`,
          stdout: "",
        }),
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
