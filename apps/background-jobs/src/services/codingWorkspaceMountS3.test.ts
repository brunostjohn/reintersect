import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, TestClock } from "effect";
import { vi } from "vitest";
import { mountS3 } from "./codingWorkspaceMountS3";

interface RecordedCommand {
  readonly args?: ReadonlyArray<string>;
  readonly command: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly ownership?: "background" | "foreground";
  readonly sudo?: boolean;
}

const successfulResult = (command: string, exitCode = 0) =>
  Effect.succeed({ commandId: command, exitCode, output: "", stderr: "", stdout: "" });

describe("coding workspace Mountpoint adapter", () => {
  it.effect("installs and mounts through privileged structured commands", () => {
    const calls: RecordedCommand[] = [];
    const transferToBackground = vi.fn();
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
      startCommand: (options: RecordedCommand) => {
        calls.push(options);
        return Effect.succeed({
          id: "mount-s3",
          status: "running",
          getLogs: Effect.succeed({ output: "", stderr: "", stdout: "" }),
          stop: Effect.void,
          transferToBackground: Effect.sync(transferToBackground),
        });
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
        profile: "scoped-attachments",
      });

      expect(calls.map(({ command }) => command)).toEqual([
        "command -v mount-s3 >/dev/null 2>&1",
        "sh",
        "mkdir",
        "mountpoint",
        "mount-s3",
        "mountpoint",
      ]);
      expect(calls.find(({ command }) => command === "sh")?.args?.[1]).toContain(
        "sudo flock --close --exclusive /run/lock/reintersect-apt.lock",
      );
      expect(calls.find(({ command }) => command === "mkdir")?.sudo).toBe(true);
      expect(calls.find(({ command }) => command === "mount-s3")).toMatchObject({
        args: expect.arrayContaining([
          "--allow-other",
          "--foreground",
          "--profile",
          "scoped-attachments",
          "--region",
          "--read-only",
        ]),
        environment: undefined,
        sudo: true,
      });
      expect(calls.find(({ command }) => command === "mount-s3")?.args).not.toContain(
        "--no-sign-request",
      );
      expect(transferToBackground).toHaveBeenCalledOnce();
    });
  });

  it.effect("reuses an existing mount after checking its scoped profile", () => {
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
      profile: "scoped-attachments",
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(calls.some(({ command }) => command === "python3")).toBe(true);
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
        profile: "scoped-attachments",
      }).pipe(Effect.flip);

      expect(error.output).toBe("The sandbox operation timed out");
    });
  });

  it.effect("fails immediately when the foreground Mountpoint process exits", () => {
    const stop = vi.fn();
    const finished = {
      id: "mount-s3",
      status: "finished",
      getLogs: Effect.succeed({
        output: "mountpoint rejected the endpoint",
        stderr: "mountpoint rejected the endpoint",
        stdout: "",
      }),
      stop: Effect.sync(stop),
      transferToBackground: Effect.void,
    };
    const sandbox = {
      executeCommand: () => successfulResult("installed"),
      runCommand: ({ command }: RecordedCommand) =>
        successfulResult(command, command === "mountpoint" ? 1 : 0),
      startCommand: () => Effect.succeed(finished),
      getCommand: () => Effect.succeed(finished),
    } as unknown as VercelSandboxInstance;

    return Effect.gen(function* () {
      const error = yield* mountS3({
        args: ["--read-only"],
        bucket: "attachments",
        endpoint: "https://example.r2.cloudflarestorage.com",
        mountPath: "/mnt/attachments",
        prefix: "org/conversation/",
        sandbox,
        profile: "scoped-attachments",
      }).pipe(Effect.flip);

      expect(error.output).toBe("mountpoint rejected the endpoint");
      expect(stop).toHaveBeenCalledOnce();
    });
  });

  it.effect("bounds the wait for a running mount process", () => {
    const stop = vi.fn();
    const running = {
      id: "mount-s3",
      status: "running",
      getLogs: Effect.succeed({ output: "", stderr: "", stdout: "" }),
      stop: Effect.sync(stop),
      transferToBackground: Effect.void,
    };
    const sandbox = {
      executeCommand: () => successfulResult("installed"),
      runCommand: ({ command }: RecordedCommand) =>
        successfulResult(command, command === "mountpoint" ? 1 : 0),
      startCommand: () => Effect.succeed(running),
      getCommand: () => Effect.succeed(running),
    } as unknown as VercelSandboxInstance;

    return Effect.gen(function* () {
      const fiber = yield* mountS3({
        args: ["--read-only"],
        bucket: "attachments",
        endpoint: "https://example.r2.cloudflarestorage.com",
        mountPath: "/mnt/attachments",
        prefix: "org/conversation/",
        sandbox,
        profile: "scoped-attachments",
      }).pipe(Effect.flip, Effect.fork);
      yield* TestClock.adjust("121 seconds");
      const error = yield* Fiber.join(fiber);

      expect(error.output).toBe("Mountpoint did not become ready within 120 seconds.");
      expect(stop).toHaveBeenCalledOnce();
    });
  });
  it.effect("keeps only the matching scoped mount and rejects mismatches without remounting", () =>
    Effect.forEach(
      [
        { identityCode: 0, resultTag: "Right" },
        { identityCode: 20, resultTag: "Left" },
      ],
      ({ identityCode, resultTag }) => {
        const calls: RecordedCommand[] = [];
        const sandbox = {
          executeCommand: () => successfulResult("installed"),
          runCommand: (options: RecordedCommand) => {
            calls.push(options);
            return successfulResult(
              options.command,
              options.command === "python3" ? identityCode : 0,
            );
          },
          startCommand: (options: RecordedCommand) => {
            calls.push(options);
            return Effect.succeed({
              id: "mount-s3",
              status: "running",
              getLogs: Effect.succeed({ output: "", stderr: "", stdout: "" }),
              stop: Effect.void,
              transferToBackground: Effect.void,
            });
          },
        } as unknown as VercelSandboxInstance;
        return Effect.gen(function* () {
          const result = yield* mountS3({
            args: ["--read-only"],
            bucket: "attachments",
            endpoint: "https://example.r2.cloudflarestorage.com",
            mountPath: "/mnt/attachments",
            prefix: "org/conversation/",
            profile: "scoped-attachments",
            sandbox,
          }).pipe(Effect.either);

          expect(result._tag).toBe(resultTag);
          expect(calls.filter(({ command }) => command === "umount")).toHaveLength(0);
          expect(calls.filter(({ command }) => command === "mount-s3")).toHaveLength(0);
        });
      },
    ),
  );
});
