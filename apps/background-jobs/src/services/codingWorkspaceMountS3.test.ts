import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { mountS3 } from "./codingWorkspaceMountS3";

interface RecordedCommand {
  readonly args?: ReadonlyArray<string>;
  readonly command: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly sudo?: boolean;
}

const successfulResult = (command: string, exitCode = 0) =>
  Effect.succeed({ commandId: command, exitCode, output: "", stderr: "", stdout: "" });

describe("coding workspace Mountpoint adapter", () => {
  it.effect("installs and mounts through privileged structured commands", () => {
    const calls: RecordedCommand[] = [];
    const sandbox = {
      executeCommand: (options: RecordedCommand) => {
        calls.push(options);
        return successfulResult(options.command, 1);
      },
      runCommand: (options: RecordedCommand) => {
        calls.push(options);
        if (options.command !== "mountpoint") return successfulResult(options.command);

        const mountpointChecks = calls.filter(({ command }) => command === "mountpoint").length;
        return successfulResult(options.command, mountpointChecks === 1 ? 1 : 0);
      },
    } as unknown as VercelSandboxInstance;

    return Effect.gen(function* () {
      yield* mountS3({
        args: ["--read-only"],
        bucket: "attachments",
        endpoint: "https://example.r2.cloudflarestorage.com",
        mountPath: "/mnt/attachments",
        prefix: "org/conversation/",
        sandbox,
        unsigned: true,
      });

      expect(calls.map(({ command }) => command)).toEqual([
        "command -v mount-s3 >/dev/null 2>&1",
        "curl",
        "apt-get",
        "apt-get",
        "mkdir",
        "mountpoint",
        "mount-s3",
        "mountpoint",
      ]);
      expect(calls.filter(({ command }) => command === "apt-get").every(({ sudo }) => sudo)).toBe(
        true,
      );
      expect(calls.find(({ command }) => command === "mkdir")?.sudo).toBe(true);
      expect(calls.find(({ command }) => command === "mount-s3")).toMatchObject({
        args: expect.arrayContaining(["--allow-other", "--no-sign-request", "--read-only"]),
        environment: undefined,
        sudo: true,
      });
    });
  });

  it.effect("leaves an existing mount alone", () => {
    const calls: RecordedCommand[] = [];
    const sandbox = {
      executeCommand: (options: RecordedCommand) => {
        calls.push(options);
        return successfulResult(options.command);
      },
      runCommand: (options: RecordedCommand) => {
        calls.push(options);
        return successfulResult(options.command);
      },
    } as unknown as VercelSandboxInstance;

    return mountS3({
      args: ["--read-only"],
      bucket: "attachments",
      endpoint: "https://example.r2.cloudflarestorage.com",
      mountPath: "/mnt/attachments",
      prefix: "org/conversation/",
      sandbox,
      unsigned: true,
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(calls.some(({ command }) => command === "mount-s3")).toBe(false);
          expect(calls.some(({ command }) => command === "curl")).toBe(false);
        }),
      ),
    );
  });

  it.effect("preserves safe SDK failure diagnostics", () => {
    const sandbox = {
      executeCommand: () => Effect.fail({ message: "The sandbox operation timed out" }),
    } as unknown as VercelSandboxInstance;

    return Effect.gen(function* () {
      const error = yield* mountS3({
        args: ["--read-only"],
        bucket: "attachments",
        endpoint: "https://example.r2.cloudflarestorage.com",
        mountPath: "/mnt/attachments",
        prefix: "org/conversation/",
        sandbox,
        unsigned: true,
      }).pipe(Effect.flip);

      expect(error.output).toBe("The sandbox operation timed out");
    });
  });
});
